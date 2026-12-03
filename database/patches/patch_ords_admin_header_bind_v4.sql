-- Bind the admin token from an explicit ORDS HTTP HEADER parameter.
-- Run as WKSP_ZEROWASTEEXCHANGE after patch_ords_admin_accounts.sql.
-- The signed token remains validated using the existing database secret.

CREATE OR REPLACE FUNCTION ZWE_ORDS_AUTH_SUBJECT_FROM_TOKEN(
  P_TOKEN IN VARCHAR2
) RETURN VARCHAR2 IS
  L_EMAIL VARCHAR2(320);
  L_EXP VARCHAR2(12);
  L_HASH VARCHAR2(64);
  L_EXPECT VARCHAR2(64);
  P1 PLS_INTEGER;
  P2 PLS_INTEGER;
BEGIN
  IF P_TOKEN IS NULL THEN
    RAISE_APPLICATION_ERROR(-20990, 'Missing authentication token.');
  END IF;

  P1 := INSTR(P_TOKEN, '|');
  P2 := INSTR(P_TOKEN, '|', P1 + 1);
  IF P1 = 0 OR P2 = 0 THEN
    RAISE_APPLICATION_ERROR(-20991, 'Malformed token.');
  END IF;

  L_EMAIL := LOWER(SUBSTR(P_TOKEN, 1, P1 - 1));
  L_EXP := SUBSTR(P_TOKEN, P1 + 1, P2 - P1 - 1);
  L_HASH := LOWER(SUBSTR(P_TOKEN, P2 + 1));

  SELECT LOWER(RAWTOHEX(STANDARD_HASH(
           L_EMAIL || '|' || L_EXP || '|' || ZWE_DEMO_SECRET, 'SHA256'
         )))
    INTO L_EXPECT
    FROM DUAL;

  IF L_HASH <> L_EXPECT THEN
    RAISE_APPLICATION_ERROR(-20992, 'Invalid token signature.');
  END IF;
  IF L_EXP < TO_CHAR(ZWE_NOW, 'YYYYMMDDHH24MI') THEN
    RAISE_APPLICATION_ERROR(-20993, 'Token expired.');
  END IF;

  RETURN L_EMAIL;
END;
/

BEGIN
  ORDS.DEFINE_PARAMETER(
    p_module_name => 'zwe',
    p_pattern => 'admin/accounts/',
    p_method => 'GET',
    p_name => 'X-ZWE-Token',
    p_bind_variable_name => 'P_AUTH_TOKEN',
    p_source_type => 'HEADER',
    p_param_type => 'STRING',
    p_access_method => 'IN',
    p_comments => 'Signed ZWE admin token'
  );
  ORDS.DEFINE_PARAMETER(
    p_module_name => 'zwe',
    p_pattern => 'admin/accounts/',
    p_method => 'POST',
    p_name => 'X-ZWE-Token',
    p_bind_variable_name => 'P_AUTH_TOKEN',
    p_source_type => 'HEADER',
    p_param_type => 'STRING',
    p_access_method => 'IN',
    p_comments => 'Signed ZWE admin token'
  );
  ORDS.DEFINE_PARAMETER(
    p_module_name => 'zwe',
    p_pattern => 'admin/overview',
    p_method => 'GET',
    p_name => 'X-ZWE-Token',
    p_bind_variable_name => 'P_AUTH_TOKEN',
    p_source_type => 'HEADER',
    p_param_type => 'STRING',
    p_access_method => 'IN',
    p_comments => 'Signed ZWE admin token'
  );

  ORDS.DEFINE_HANDLER(
    p_module_name => 'zwe',
    p_pattern => 'admin/accounts/',
    p_method => 'GET',
    p_source_type => ORDS.source_type_plsql,
    p_source => q'~
DECLARE
  L_ROLE VARCHAR2(20);
  L_PROVIDER_ID NUMBER;
  L_RECEIVER_ID NUMBER;
  L_ERROR_CODE NUMBER;
  L_BODY CLOB;

  PROCEDURE SEND_BODY IS
    L_POS PLS_INTEGER := 1;
    L_LENGTH PLS_INTEGER;
  BEGIN
    OWA_UTIL.MIME_HEADER('application/json', FALSE);
    OWA_UTIL.HTTP_HEADER_CLOSE;
    L_LENGTH := DBMS_LOB.GETLENGTH(L_BODY);
    WHILE L_POS <= L_LENGTH LOOP
      HTP.PRN(DBMS_LOB.SUBSTR(L_BODY, 32767, L_POS));
      L_POS := L_POS + 32767;
    END LOOP;
    APEX_JSON.FREE_OUTPUT;
  END;

  PROCEDURE WRITE_ERROR(P_MESSAGE VARCHAR2) IS
  BEGIN
    APEX_JSON.INITIALIZE_CLOB_OUTPUT;
    APEX_JSON.OPEN_OBJECT;
    APEX_JSON.WRITE('message', P_MESSAGE);
    APEX_JSON.CLOSE_OBJECT;
    L_BODY := APEX_JSON.GET_CLOB_OUTPUT;
    SEND_BODY;
  END;
BEGIN
  ZWE_RESOLVE_AUTH_ACCOUNT(
    ZWE_ORDS_AUTH_SUBJECT_FROM_TOKEN(:P_AUTH_TOKEN),
    L_ROLE,
    L_PROVIDER_ID,
    L_RECEIVER_ID
  );

  IF L_ROLE IS NULL OR L_ROLE <> 'ADMIN' THEN
    :status_code := 403;
    WRITE_ERROR('Administrator access required.');
  ELSE
    APEX_JSON.INITIALIZE_CLOB_OUTPUT;
    APEX_JSON.OPEN_OBJECT;
    APEX_JSON.OPEN_ARRAY('items');
    FOR R IN (
      SELECT ACCOUNT_TYPE, ACCOUNT_ID, NAME, ACCOUNT_SUBTYPE, CONTACT_NAME,
             EMAIL, PHONE, ADDRESS, VERIFICATION_STATUS, ACCOUNT_STATUS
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
       ORDER BY CREATED_AT DESC, ACCOUNT_TYPE, ACCOUNT_ID
    ) LOOP
      APEX_JSON.OPEN_OBJECT;
      APEX_JSON.WRITE('account_type', R.ACCOUNT_TYPE);
      APEX_JSON.WRITE('account_id', R.ACCOUNT_ID);
      APEX_JSON.WRITE('name', R.NAME);
      APEX_JSON.WRITE('account_subtype', R.ACCOUNT_SUBTYPE);
      APEX_JSON.WRITE('contact_name', R.CONTACT_NAME);
      APEX_JSON.WRITE('email', R.EMAIL);
      APEX_JSON.WRITE('phone', R.PHONE);
      APEX_JSON.WRITE('address', R.ADDRESS);
      APEX_JSON.WRITE('verification_status', R.VERIFICATION_STATUS);
      APEX_JSON.WRITE('account_status', R.ACCOUNT_STATUS);
      APEX_JSON.CLOSE_OBJECT;
    END LOOP;
    APEX_JSON.CLOSE_ARRAY;
    APEX_JSON.CLOSE_OBJECT;
    L_BODY := APEX_JSON.GET_CLOB_OUTPUT;
    :status_code := 200;
    SEND_BODY;
  END IF;
EXCEPTION
  WHEN OTHERS THEN
    L_ERROR_CODE := SQLCODE;
    IF L_ERROR_CODE = -20990 THEN
      :status_code := 401;
      WRITE_ERROR('The admin token header was not received by ORDS.');
    ELSIF L_ERROR_CODE = -20991 THEN
      :status_code := 401;
      WRITE_ERROR('ORDS received a malformed admin token.');
    ELSIF L_ERROR_CODE = -20992 THEN
      :status_code := 401;
      WRITE_ERROR('The admin token signature is invalid.');
    ELSIF L_ERROR_CODE = -20993 THEN
      :status_code := 401;
      WRITE_ERROR('The admin token expired; sign in again.');
    ELSIF L_ERROR_CODE = -20001 THEN
      :status_code := 403;
      WRITE_ERROR('The token subject is not linked to an active ZWE account.');
    ELSE
      :status_code := 500;
      WRITE_ERROR('Oracle could not load admin accounts.');
    END IF;
END;
~'
  );

  ORDS.DEFINE_HANDLER(
    p_module_name => 'zwe',
    p_pattern => 'admin/overview',
    p_method => 'GET',
    p_source_type => ORDS.source_type_plsql,
    p_source => q'~
DECLARE
  L_ROLE VARCHAR2(20);
  L_PROVIDER_ID NUMBER;
  L_RECEIVER_ID NUMBER;
  L_PROVIDER_COUNT NUMBER;
  L_RECEIVER_COUNT NUMBER;
  L_FOOD_LISTINGS NUMBER;
  L_TOTAL_CLAIMS NUMBER;
  L_CONFIRMED_KG_DIVERTED NUMBER;
  L_ERROR_CODE NUMBER;
  L_BODY CLOB;

  PROCEDURE SEND_BODY IS
    L_POS PLS_INTEGER := 1;
    L_LENGTH PLS_INTEGER;
  BEGIN
    OWA_UTIL.MIME_HEADER('application/json', FALSE);
    OWA_UTIL.HTTP_HEADER_CLOSE;
    L_LENGTH := DBMS_LOB.GETLENGTH(L_BODY);
    WHILE L_POS <= L_LENGTH LOOP
      HTP.PRN(DBMS_LOB.SUBSTR(L_BODY, 32767, L_POS));
      L_POS := L_POS + 32767;
    END LOOP;
    APEX_JSON.FREE_OUTPUT;
  END;

  PROCEDURE WRITE_ERROR(P_MESSAGE VARCHAR2) IS
  BEGIN
    APEX_JSON.INITIALIZE_CLOB_OUTPUT;
    APEX_JSON.OPEN_OBJECT;
    APEX_JSON.WRITE('message', P_MESSAGE);
    APEX_JSON.CLOSE_OBJECT;
    L_BODY := APEX_JSON.GET_CLOB_OUTPUT;
    SEND_BODY;
  END;
BEGIN
  ZWE_RESOLVE_AUTH_ACCOUNT(
    ZWE_ORDS_AUTH_SUBJECT_FROM_TOKEN(:P_AUTH_TOKEN),
    L_ROLE,
    L_PROVIDER_ID,
    L_RECEIVER_ID
  );

  IF L_ROLE IS NULL OR L_ROLE <> 'ADMIN' THEN
    :status_code := 403;
    WRITE_ERROR('Administrator access required.');
  ELSE
    SELECT PROVIDER_COUNT, RECEIVER_COUNT, FOOD_LISTINGS, TOTAL_CLAIMS,
           CONFIRMED_KG_DIVERTED
      INTO L_PROVIDER_COUNT, L_RECEIVER_COUNT, L_FOOD_LISTINGS, L_TOTAL_CLAIMS,
           L_CONFIRMED_KG_DIVERTED
      FROM ZWE_ADMIN_OVERVIEW_V;
    APEX_JSON.INITIALIZE_CLOB_OUTPUT;
    APEX_JSON.OPEN_OBJECT;
    APEX_JSON.WRITE('provider_count', L_PROVIDER_COUNT);
    APEX_JSON.WRITE('receiver_count', L_RECEIVER_COUNT);
    APEX_JSON.WRITE('food_listings', L_FOOD_LISTINGS);
    APEX_JSON.WRITE('total_claims', L_TOTAL_CLAIMS);
    APEX_JSON.WRITE('confirmed_kg_diverted', L_CONFIRMED_KG_DIVERTED);
    APEX_JSON.CLOSE_OBJECT;
    L_BODY := APEX_JSON.GET_CLOB_OUTPUT;
    :status_code := 200;
    SEND_BODY;
  END IF;
EXCEPTION
  WHEN OTHERS THEN
    L_ERROR_CODE := SQLCODE;
    IF L_ERROR_CODE = -20990 THEN
      :status_code := 401;
      WRITE_ERROR('The admin token header was not received by ORDS.');
    ELSIF L_ERROR_CODE = -20991 THEN
      :status_code := 401;
      WRITE_ERROR('ORDS received a malformed admin token.');
    ELSIF L_ERROR_CODE = -20992 THEN
      :status_code := 401;
      WRITE_ERROR('The admin token signature is invalid.');
    ELSIF L_ERROR_CODE = -20993 THEN
      :status_code := 401;
      WRITE_ERROR('The admin token expired; sign in again.');
    ELSIF L_ERROR_CODE = -20001 THEN
      :status_code := 403;
      WRITE_ERROR('The token subject is not linked to an active ZWE account.');
    ELSE
      :status_code := 500;
      WRITE_ERROR('Oracle could not load the admin overview.');
    END IF;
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
    OWA_UTIL.MIME_HEADER('application/json', FALSE);
    OWA_UTIL.HTTP_HEADER_CLOSE;
    HTP.P(P_BODY);
  END;
BEGIN
  ZWE_RESOLVE_AUTH_ACCOUNT(
    ZWE_ORDS_AUTH_SUBJECT_FROM_TOKEN(:P_AUTH_TOKEN),
    L_ROLE,
    L_PROVIDER_ID,
    L_RECEIVER_ID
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
           SET ACCOUNT_STATUS = 'INACTIVE', UPDATED_AT = SYSTIMESTAMP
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
           SET ACCOUNT_STATUS = 'INACTIVE', UPDATED_AT = SYSTIMESTAMP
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
