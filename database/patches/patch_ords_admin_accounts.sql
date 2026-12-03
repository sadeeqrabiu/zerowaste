-- Install after patch_ords_auth_registration_v2.sql as WKSP_ZEROWASTEEXCHANGE.
-- Adds password-based login for the existing admin identity and protected
-- Oracle-backed admin overview, account listing, verification, editing, and
-- deactivation.
--
-- After installing this patch, set a private admin password in SQL Workshop:
--   BEGIN ZWE_SET_ADMIN_PASSWORD('replace-with-a-long-private-password'); END;
--   /
-- Do not put the password in source control or send it in chat.

DECLARE
  L_COUNT NUMBER;
BEGIN
  SELECT COUNT(*) INTO L_COUNT
    FROM USER_CONSTRAINTS
   WHERE TABLE_NAME = 'ZWE_DEMO_CREDENTIALS'
     AND CONSTRAINT_NAME = 'CK_ZWE_DEMO_ROLE';
  IF L_COUNT > 0 THEN
    EXECUTE IMMEDIATE 'ALTER TABLE ZWE_DEMO_CREDENTIALS DROP CONSTRAINT CK_ZWE_DEMO_ROLE';
  END IF;
  EXECUTE IMMEDIATE q'[
    ALTER TABLE ZWE_DEMO_CREDENTIALS
      ADD CONSTRAINT CK_ZWE_DEMO_ROLE
      CHECK (ACCOUNT_ROLE IN ('PROVIDER','RECEIVER','ADMIN'))
  ]';
END;
/

CREATE OR REPLACE PROCEDURE ZWE_SET_ADMIN_PASSWORD(
  P_PASSWORD IN VARCHAR2
) IS
  L_EMAIL CONSTANT VARCHAR2(320) := 'admin@zwe.example';
  L_ADMIN_COUNT NUMBER;
  L_HASH RAW(32);
BEGIN
  IF P_PASSWORD IS NULL OR LENGTH(P_PASSWORD) < 12 THEN
    RAISE_APPLICATION_ERROR(-20701,'Admin password must be at least 12 characters.');
  END IF;

  SELECT COUNT(*) INTO L_ADMIN_COUNT
    FROM ZWE_USER_ACCOUNTS
   WHERE AUTH_SUBJECT = L_EMAIL
     AND EMAIL_NORMALIZED = L_EMAIL
     AND ACCOUNT_ROLE = 'ADMIN'
     AND IS_ACTIVE = 'Y';
  IF L_ADMIN_COUNT = 0 THEN
    RAISE_APPLICATION_ERROR(-20702,'The active admin@zwe.example account was not found.');
  END IF;

  SELECT STANDARD_HASH(P_PASSWORD,'SHA256') INTO L_HASH FROM DUAL;

  MERGE INTO ZWE_DEMO_CREDENTIALS C
  USING (SELECT L_EMAIL EMAIL_NORMALIZED FROM DUAL) S
     ON (C.EMAIL_NORMALIZED = S.EMAIL_NORMALIZED)
  WHEN MATCHED THEN UPDATE SET
    C.PASSWORD_HASH = L_HASH,
    C.ACCOUNT_ROLE = 'ADMIN',
    C.PROVIDER_ID = NULL,
    C.RECEIVER_ID = NULL,
    C.IS_ACTIVE = 'Y'
  WHEN NOT MATCHED THEN INSERT
    (EMAIL_NORMALIZED,PASSWORD_HASH,ACCOUNT_ROLE,PROVIDER_ID,RECEIVER_ID,IS_ACTIVE)
    VALUES (L_EMAIL,L_HASH,'ADMIN',NULL,NULL,'Y');

  COMMIT;
END;
/

CREATE OR REPLACE PROCEDURE ZWE_DEMO_LOGIN(
  P_EMAIL IN VARCHAR2,
  P_PASSWORD IN VARCHAR2,
  P_LOGIN_OK OUT NUMBER,
  P_ACCOUNT_ROLE OUT VARCHAR2,
  P_PROVIDER_ID OUT NUMBER,
  P_RECEIVER_ID OUT NUMBER,
  P_VERIFICATION_STATUS OUT VARCHAR2,
  P_ACCOUNT_STATUS OUT VARCHAR2
) IS
  L_EMAIL VARCHAR2(320) := LOWER(TRIM(P_EMAIL));
  L_HASH RAW(32);
BEGIN
  P_LOGIN_OK := 0;
  P_ACCOUNT_ROLE := NULL;
  P_PROVIDER_ID := NULL;
  P_RECEIVER_ID := NULL;
  P_VERIFICATION_STATUS := NULL;
  P_ACCOUNT_STATUS := NULL;

  IF P_EMAIL IS NULL OR P_PASSWORD IS NULL THEN
    RETURN;
  END IF;

  SELECT STANDARD_HASH(P_PASSWORD,'SHA256') INTO L_HASH FROM DUAL;

  SELECT ACCOUNT_ROLE,PROVIDER_ID,RECEIVER_ID
    INTO P_ACCOUNT_ROLE,P_PROVIDER_ID,P_RECEIVER_ID
    FROM ZWE_DEMO_CREDENTIALS
   WHERE EMAIL_NORMALIZED = L_EMAIL
     AND PASSWORD_HASH = L_HASH
     AND IS_ACTIVE = 'Y';

  IF P_ACCOUNT_ROLE = 'PROVIDER' THEN
    SELECT VERIFICATION_STATUS,ACCOUNT_STATUS
      INTO P_VERIFICATION_STATUS,P_ACCOUNT_STATUS
      FROM ZWE_PROVIDERS
     WHERE PROVIDER_ID = P_PROVIDER_ID;
  ELSIF P_ACCOUNT_ROLE = 'RECEIVER' THEN
    SELECT VERIFICATION_STATUS,ACCOUNT_STATUS
      INTO P_VERIFICATION_STATUS,P_ACCOUNT_STATUS
      FROM ZWE_RECEIVERS
     WHERE RECEIVER_ID = P_RECEIVER_ID;
  ELSIF P_ACCOUNT_ROLE = 'ADMIN' THEN
    SELECT 'VERIFIED','ACTIVE'
      INTO P_VERIFICATION_STATUS,P_ACCOUNT_STATUS
      FROM ZWE_USER_ACCOUNTS
     WHERE AUTH_SUBJECT = L_EMAIL
       AND ACCOUNT_ROLE = 'ADMIN'
       AND IS_ACTIVE = 'Y';
  ELSE
    RETURN;
  END IF;

  P_LOGIN_OK := 1;
EXCEPTION
  WHEN NO_DATA_FOUND THEN
    P_LOGIN_OK := 0;
    P_ACCOUNT_ROLE := NULL;
    P_PROVIDER_ID := NULL;
    P_RECEIVER_ID := NULL;
    P_VERIFICATION_STATUS := NULL;
    P_ACCOUNT_STATUS := NULL;
END;
/

CREATE OR REPLACE VIEW ZWE_ADMIN_OVERVIEW_V AS
SELECT (SELECT COUNT(*) FROM ZWE_PROVIDERS) PROVIDER_COUNT,
       (SELECT COUNT(*) FROM ZWE_RECEIVERS) RECEIVER_COUNT,
       (SELECT COUNT(*) FROM ZWE_PROVIDERS WHERE VERIFICATION_STATUS='PENDING') PENDING_PROVIDERS,
       (SELECT COUNT(*) FROM ZWE_RECEIVERS WHERE VERIFICATION_STATUS='PENDING') PENDING_RECEIVERS,
       (SELECT COUNT(*) FROM ZWE_FOOD_ITEMS) FOOD_LISTINGS,
       (SELECT COUNT(*) FROM ZWE_CLAIMS) TOTAL_CLAIMS,
       (SELECT COUNT(*) FROM ZWE_CLAIMS WHERE CLAIM_STATUS='COLLECTED') CONFIRMED_COLLECTIONS,
       (SELECT NVL(SUM(QUANTITY_CLAIMED_KG),0)
          FROM ZWE_CLAIMS WHERE CLAIM_STATUS='COLLECTED') CONFIRMED_KG_DIVERTED
  FROM DUAL;
/

BEGIN
  ORDS.DEFINE_TEMPLATE(
    p_module_name => 'zwe',
    p_pattern => 'admin/overview',
    p_comments => 'Admin dashboard overview'
  );

  ORDS.DEFINE_HANDLER(
    p_module_name => 'zwe',
    p_pattern => 'admin/overview',
    p_method => 'GET',
    p_source_type => ORDS.source_type_collection_feed,
    p_source => q'~
DECLARE
  L_ROLE VARCHAR2(20);
  L_PROVIDER_ID NUMBER;
  L_RECEIVER_ID NUMBER;
  L_ERROR_CODE NUMBER;
BEGIN
  ZWE_RESOLVE_AUTH_ACCOUNT(
    ZWE_ORDS_AUTH_SUBJECT(),L_ROLE,L_PROVIDER_ID,L_RECEIVER_ID
  );
  IF L_ROLE IS NULL OR L_ROLE <> 'ADMIN' THEN
    :status_code := 403;
    OPEN :result FOR SELECT 1 AS EMPTY FROM DUAL WHERE 1=0;
  ELSE
    OPEN :result FOR
      SELECT PROVIDER_COUNT,RECEIVER_COUNT,FOOD_LISTINGS,TOTAL_CLAIMS,
             CONFIRMED_KG_DIVERTED
        FROM ZWE_ADMIN_OVERVIEW_V;
  END IF;
EXCEPTION
  WHEN OTHERS THEN
    L_ERROR_CODE := SQLCODE;
    IF L_ERROR_CODE IN (-20990,-20991,-20992,-20993,-20001) THEN
      :status_code := 401;
    ELSE
      :status_code := 500;
    END IF;
    OPEN :result FOR SELECT 1 AS EMPTY FROM DUAL WHERE 1=0;
END;
~'
  );

  ORDS.DEFINE_TEMPLATE(
    p_module_name => 'zwe',
    p_pattern => 'admin/accounts/',
    p_comments => 'Admin account list and management'
  );

  ORDS.DEFINE_HANDLER(
    p_module_name => 'zwe',
    p_pattern => 'admin/accounts/',
    p_method => 'GET',
    p_source_type => ORDS.source_type_collection_feed,
    p_source => q'~
DECLARE
  L_ROLE VARCHAR2(20);
  L_PROVIDER_ID NUMBER;
  L_RECEIVER_ID NUMBER;
  L_ERROR_CODE NUMBER;
BEGIN
  ZWE_RESOLVE_AUTH_ACCOUNT(
    ZWE_ORDS_AUTH_SUBJECT(),L_ROLE,L_PROVIDER_ID,L_RECEIVER_ID
  );
  IF L_ROLE IS NULL OR L_ROLE <> 'ADMIN' THEN
    :status_code := 403;
    OPEN :result FOR SELECT 1 AS EMPTY FROM DUAL WHERE 1=0;
  ELSE
    OPEN :result FOR
      SELECT ACCOUNT_TYPE,ACCOUNT_ID,NAME,ACCOUNT_SUBTYPE,CONTACT_NAME,EMAIL,
             PHONE,ADDRESS,VERIFICATION_STATUS,ACCOUNT_STATUS,CREATED_AT
        FROM (
          SELECT 'PROVIDER' ACCOUNT_TYPE,
                 PROVIDER_ID ACCOUNT_ID,
                 BUSINESS_NAME NAME,
                 BUSINESS_TYPE ACCOUNT_SUBTYPE,
                 CONTACT_NAME,
                 EMAIL,
                 PHONE,
                 BUSINESS_ADDRESS ADDRESS,
                 VERIFICATION_STATUS,
                 ACCOUNT_STATUS,
                 CREATED_AT
            FROM ZWE_PROVIDERS
          UNION ALL
          SELECT 'CLIENT' ACCOUNT_TYPE,
                 RECEIVER_ID ACCOUNT_ID,
                 DISPLAY_NAME NAME,
                 RECEIVER_TYPE ACCOUNT_SUBTYPE,
                 CONTACT_NAME,
                 EMAIL,
                 PHONE,
                 ADDRESS,
                 VERIFICATION_STATUS,
                 ACCOUNT_STATUS,
                 CREATED_AT
            FROM ZWE_RECEIVERS
        )
       ORDER BY CREATED_AT DESC,ACCOUNT_TYPE,ACCOUNT_ID;
  END IF;
EXCEPTION
  WHEN OTHERS THEN
    L_ERROR_CODE := SQLCODE;
    IF L_ERROR_CODE IN (-20990,-20991,-20992,-20993,-20001) THEN
      :status_code := 401;
    ELSE
      :status_code := 500;
    END IF;
    OPEN :result FOR SELECT 1 AS EMPTY FROM DUAL WHERE 1=0;
END;
~'
  );

  ORDS.DEFINE_HANDLER(
    p_module_name => 'zwe',
    p_pattern => 'admin/accounts/',
    p_method => 'POST',
    p_source_type => ORDS.source_type_plsql,
    p_mimes_allowed => 'application/json',
    p_source => q'~
DECLARE
  J JSON_OBJECT_T;
  L_ROLE VARCHAR2(20);
  L_PROVIDER_ID NUMBER;
  L_RECEIVER_ID NUMBER;
  L_ACCOUNT_TYPE VARCHAR2(20);
  L_ACTION VARCHAR2(20);
  L_ACCOUNT_ID NUMBER;
  L_NAME VARCHAR2(200);
  L_SUBTYPE VARCHAR2(40);
  L_CONTACT_NAME VARCHAR2(150);
  L_PHONE VARCHAR2(30);
  L_ADDRESS VARCHAR2(500);
  L_ERROR_CODE NUMBER;

  PROCEDURE SEND_JSON(P_BODY VARCHAR2) IS
  BEGIN
    OWA_UTIL.MIME_HEADER('application/json',FALSE);
    OWA_UTIL.HTTP_HEADER_CLOSE;
    HTP.P(P_BODY);
  END;
BEGIN
  ZWE_RESOLVE_AUTH_ACCOUNT(
    ZWE_ORDS_AUTH_SUBJECT(),L_ROLE,L_PROVIDER_ID,L_RECEIVER_ID
  );

  IF L_ROLE IS NULL OR L_ROLE <> 'ADMIN' THEN
    :status_code := 403;
    SEND_JSON('{"success":false,"message":"Administrator access required."}');
  ELSE
    J := JSON_OBJECT_T.PARSE(:body_text);
    L_ACCOUNT_TYPE := UPPER(TRIM(J.GET_STRING('accountType')));
    L_ACTION := UPPER(TRIM(J.GET_STRING('action')));
    L_ACCOUNT_ID := J.GET_NUMBER('accountId');
    L_NAME := TRIM(J.GET_STRING('name'));
    L_SUBTYPE := UPPER(TRIM(J.GET_STRING('subType')));
    L_CONTACT_NAME := TRIM(J.GET_STRING('contactName'));
    L_PHONE := TRIM(J.GET_STRING('phone'));
    L_ADDRESS := TRIM(J.GET_STRING('address'));

    IF L_ACCOUNT_TYPE IS NULL OR L_ACCOUNT_TYPE NOT IN ('PROVIDER','CLIENT')
       OR L_ACCOUNT_ID IS NULL THEN
      :status_code := 400;
      SEND_JSON('{"success":false,"message":"A valid account type and ID are required."}');
    ELSIF L_ACTION IN ('VERIFY','REJECT') THEN
      IF L_ACCOUNT_TYPE = 'PROVIDER' AND L_ACTION = 'VERIFY' THEN
        ZWE_VERIFY_PROVIDER(L_ACCOUNT_ID);
      ELSIF L_ACCOUNT_TYPE = 'PROVIDER' AND L_ACTION = 'REJECT' THEN
        ZWE_REJECT_PROVIDER(L_ACCOUNT_ID);
      ELSIF L_ACCOUNT_TYPE = 'CLIENT' AND L_ACTION = 'VERIFY' THEN
        ZWE_VERIFY_RECEIVER(L_ACCOUNT_ID);
      ELSE
        ZWE_REJECT_RECEIVER(L_ACCOUNT_ID);
      END IF;
      COMMIT;
      SEND_JSON('{"success":true}');
    ELSIF L_ACTION = 'UPDATE' THEN
      IF L_NAME IS NULL OR LENGTH(L_NAME) > 200
         OR (L_ACCOUNT_TYPE = 'PROVIDER' AND L_CONTACT_NAME IS NULL)
         OR LENGTH(L_CONTACT_NAME) > 150
         OR LENGTH(L_PHONE) > 30 OR L_ADDRESS IS NULL OR LENGTH(L_ADDRESS) > 500 THEN
        :status_code := 400;
        SEND_JSON('{"success":false,"message":"Check the name, contact, phone, and address fields."}');
      ELSIF L_ACCOUNT_TYPE = 'PROVIDER' THEN
        IF L_SUBTYPE IS NULL
           OR L_SUBTYPE NOT IN ('HOTEL','RESTAURANT','BAKERY','SUPERMARKET','CAFE','OTHER') THEN
          :status_code := 400;
          SEND_JSON('{"success":false,"message":"Choose a valid provider type."}');
        ELSE
          UPDATE ZWE_PROVIDERS
             SET BUSINESS_NAME = L_NAME,
                 BUSINESS_TYPE = L_SUBTYPE,
                 CONTACT_NAME = L_CONTACT_NAME,
                 PHONE = L_PHONE,
                 BUSINESS_ADDRESS = L_ADDRESS,
                 UPDATED_AT = SYSTIMESTAMP
           WHERE PROVIDER_ID = L_ACCOUNT_ID;
          IF SQL%ROWCOUNT = 0 THEN
            :status_code := 404;
            SEND_JSON('{"success":false,"message":"Provider account not found."}');
          ELSE
            COMMIT;
            SEND_JSON('{"success":true}');
          END IF;
        END IF;
      ELSIF L_SUBTYPE IS NULL
         OR L_SUBTYPE NOT IN ('NGO','CHARITY','SHELTER','COMMUNITY_KITCHEN','INDIVIDUAL','OTHER') THEN
        :status_code := 400;
        SEND_JSON('{"success":false,"message":"Choose a valid client type."}');
      ELSE
        UPDATE ZWE_RECEIVERS
           SET DISPLAY_NAME = L_NAME,
               RECEIVER_TYPE = L_SUBTYPE,
               CONTACT_NAME = L_CONTACT_NAME,
               PHONE = L_PHONE,
               ADDRESS = L_ADDRESS,
               UPDATED_AT = SYSTIMESTAMP
         WHERE RECEIVER_ID = L_ACCOUNT_ID;
        IF SQL%ROWCOUNT = 0 THEN
          :status_code := 404;
          SEND_JSON('{"success":false,"message":"Client account not found."}');
        ELSE
          COMMIT;
          SEND_JSON('{"success":true}');
        END IF;
      END IF;
    ELSIF L_ACTION = 'DEACTIVATE' THEN
      IF L_ACCOUNT_TYPE = 'PROVIDER' THEN
        UPDATE ZWE_PROVIDERS
           SET ACCOUNT_STATUS = 'INACTIVE',UPDATED_AT = SYSTIMESTAMP
         WHERE PROVIDER_ID = L_ACCOUNT_ID;
        IF SQL%ROWCOUNT = 0 THEN
          :status_code := 404;
          SEND_JSON('{"success":false,"message":"Provider account not found."}');
        ELSE
          UPDATE ZWE_USER_ACCOUNTS SET IS_ACTIVE = 'N' WHERE PROVIDER_ID = L_ACCOUNT_ID;
          UPDATE ZWE_DEMO_CREDENTIALS SET IS_ACTIVE = 'N' WHERE PROVIDER_ID = L_ACCOUNT_ID;
          COMMIT;
          SEND_JSON('{"success":true}');
        END IF;
      ELSE
        UPDATE ZWE_RECEIVERS
           SET ACCOUNT_STATUS = 'INACTIVE',UPDATED_AT = SYSTIMESTAMP
         WHERE RECEIVER_ID = L_ACCOUNT_ID;
        IF SQL%ROWCOUNT = 0 THEN
          :status_code := 404;
          SEND_JSON('{"success":false,"message":"Client account not found."}');
        ELSE
          UPDATE ZWE_USER_ACCOUNTS SET IS_ACTIVE = 'N' WHERE RECEIVER_ID = L_ACCOUNT_ID;
          UPDATE ZWE_DEMO_CREDENTIALS SET IS_ACTIVE = 'N' WHERE RECEIVER_ID = L_ACCOUNT_ID;
          COMMIT;
          SEND_JSON('{"success":true}');
        END IF;
      END IF;
    ELSE
      :status_code := 400;
      SEND_JSON('{"success":false,"message":"Unsupported admin account action."}');
    END IF;
  END IF;
EXCEPTION
  WHEN OTHERS THEN
    L_ERROR_CODE := SQLCODE;
    ROLLBACK;
    IF L_ERROR_CODE = -20814 THEN
      :status_code := 403;
      SEND_JSON('{"success":false,"message":"Administrator access required."}');
    ELSIF L_ERROR_CODE IN (-20990,-20991,-20992,-20993,-20001) THEN
      :status_code := 401;
      SEND_JSON('{"success":false,"message":"A valid Oracle admin session is required."}');
    ELSIF L_ERROR_CODE IN (-20501,-20502,-20503,-20504) THEN
      :status_code := 409;
      SEND_JSON('{"success":false,"message":"Only pending accounts can be verified or rejected."}');
    ELSE
      :status_code := 400;
      SEND_JSON('{"success":false,"message":"Oracle could not complete the admin account operation."}');
    END IF;
END;
~'
  );

  COMMIT;
END;
/

-- After running this patch, set the admin password separately:
-- BEGIN
--   ZWE_SET_ADMIN_PASSWORD('your-private-password-of-at-least-12-characters');
-- END;
-- /
