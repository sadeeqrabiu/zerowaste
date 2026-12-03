-- Install as WKSP_ZEROWASTEEXCHANGE after patch_ords_admin_body_auth_v5.sql.
-- Adds admin profile-photo/location editing and listing/claim activity, and
-- stores/serves showcase photos from Oracle BLOBs through a public media route.

DECLARE
  L_TABLE_COUNT PLS_INTEGER;
BEGIN
  SELECT COUNT(*) INTO L_TABLE_COUNT
    FROM USER_TABLES
   WHERE TABLE_NAME = 'ZWE_DEMO_MEDIA';
  IF L_TABLE_COUNT = 0 THEN
    EXECUTE IMMEDIATE q'[
      CREATE TABLE ZWE_DEMO_MEDIA (
        IMAGE_KEY VARCHAR2(80) PRIMARY KEY,
        CONTENT_TYPE VARCHAR2(100) NOT NULL,
        IMAGE_DATA BLOB NOT NULL,
        UPDATED_AT TIMESTAMP DEFAULT SYSTIMESTAMP NOT NULL,
        CONSTRAINT CK_ZWE_DEMO_MEDIA_KEY
          CHECK (IMAGE_KEY = LOWER(IMAGE_KEY) AND LENGTH(IMAGE_KEY) BETWEEN 1 AND 80),
        CONSTRAINT CK_ZWE_DEMO_MEDIA_TYPE
          CHECK (CONTENT_TYPE IN ('image/jpeg','image/png','image/webp'))
      )
    ]';
  END IF;
END;
/

DECLARE
  L_TABLE_COUNT PLS_INTEGER;
BEGIN
  SELECT COUNT(*) INTO L_TABLE_COUNT
    FROM USER_TABLES
   WHERE TABLE_NAME = 'ZWE_ACCOUNT_TOMBSTONES';
  IF L_TABLE_COUNT = 0 THEN
    EXECUTE IMMEDIATE q'[
      CREATE TABLE ZWE_ACCOUNT_TOMBSTONES (
        ACCOUNT_TYPE VARCHAR2(10) NOT NULL,
        ACCOUNT_ID NUMBER NOT NULL,
        DELETED_AT TIMESTAMP DEFAULT SYSTIMESTAMP NOT NULL,
        CONSTRAINT PK_ZWE_ACCOUNT_TOMBSTONES
          PRIMARY KEY (ACCOUNT_TYPE, ACCOUNT_ID),
        CONSTRAINT CK_ZWE_ACCOUNT_TOMBSTONE_TYPE
          CHECK (ACCOUNT_TYPE IN ('PROVIDER', 'CLIENT'))
      )
    ]';
  END IF;
END;
/

CREATE OR REPLACE VIEW ZWE_ADMIN_OVERVIEW_V AS
SELECT (
         SELECT COUNT(*)
           FROM ZWE_PROVIDERS P
          WHERE NOT EXISTS (
            SELECT 1 FROM ZWE_ACCOUNT_TOMBSTONES D
             WHERE D.ACCOUNT_TYPE = 'PROVIDER'
               AND D.ACCOUNT_ID = P.PROVIDER_ID
          )
       ) PROVIDER_COUNT,
       (
         SELECT COUNT(*)
           FROM ZWE_RECEIVERS R
          WHERE NOT EXISTS (
            SELECT 1 FROM ZWE_ACCOUNT_TOMBSTONES D
             WHERE D.ACCOUNT_TYPE = 'CLIENT'
               AND D.ACCOUNT_ID = R.RECEIVER_ID
          )
       ) RECEIVER_COUNT,
       (SELECT COUNT(*) FROM ZWE_PROVIDERS WHERE VERIFICATION_STATUS = 'PENDING')
         PENDING_PROVIDERS,
       (SELECT COUNT(*) FROM ZWE_RECEIVERS WHERE VERIFICATION_STATUS = 'PENDING')
         PENDING_RECEIVERS,
       (SELECT COUNT(*) FROM ZWE_FOOD_ITEMS) FOOD_LISTINGS,
       (SELECT COUNT(*) FROM ZWE_CLAIMS) TOTAL_CLAIMS,
       (SELECT COUNT(*) FROM ZWE_CLAIMS WHERE CLAIM_STATUS = 'COLLECTED')
         CONFIRMED_COLLECTIONS,
       (SELECT NVL(SUM(QUANTITY_CLAIMED_KG), 0)
          FROM ZWE_CLAIMS
         WHERE CLAIM_STATUS = 'COLLECTED') CONFIRMED_KG_DIVERTED
  FROM DUAL;
/

BEGIN
  ORDS.DEFINE_TEMPLATE(
    p_module_name => 'zwe',
    p_pattern => 'media/:image_key',
    p_comments => 'Public image bytes stored in ZWE_DEMO_MEDIA'
  );
  ORDS.DEFINE_TEMPLATE(
    p_module_name => 'zwe',
    p_pattern => 'admin/accounts-profile-query',
    p_comments => 'Admin account list including profile photos and coordinates'
  );
  ORDS.DEFINE_TEMPLATE(
    p_module_name => 'zwe',
    p_pattern => 'admin/account-profile',
    p_comments => 'Update admin-managed account profile details'
  );
  ORDS.DEFINE_TEMPLATE(
    p_module_name => 'zwe',
    p_pattern => 'admin/transactions-query',
    p_comments => 'Admin listing and claim activity using body token authentication'
  );
  ORDS.DEFINE_TEMPLATE(
    p_module_name => 'zwe',
    p_pattern => 'admin/account-delete',
    p_comments => 'Delete an account while retaining transaction history'
  );
  ORDS.DEFINE_TEMPLATE(
    p_module_name => 'zwe',
    p_pattern => 'auth/login',
    p_comments => 'Demo email/password login with profile details'
  );

  ORDS.DEFINE_HANDLER(
    p_module_name => 'zwe',
    p_pattern => 'media/:image_key',
    p_method => 'GET',
    p_source_type => ORDS.source_type_plsql,
    p_source => q'~
DECLARE
  L_IMAGE_DATA BLOB;
  L_CONTENT_TYPE VARCHAR2(100);
BEGIN
  SELECT IMAGE_DATA, CONTENT_TYPE
    INTO L_IMAGE_DATA, L_CONTENT_TYPE
    FROM ZWE_DEMO_MEDIA
   WHERE IMAGE_KEY = :image_key;

  OWA_UTIL.MIME_HEADER(L_CONTENT_TYPE, FALSE);
  HTP.P('Cache-Control: public, max-age=86400');
  OWA_UTIL.HTTP_HEADER_CLOSE;
  WPG_DOCLOAD.DOWNLOAD_FILE(L_IMAGE_DATA);
EXCEPTION
  WHEN NO_DATA_FOUND THEN
    :status_code := 404;
    OWA_UTIL.MIME_HEADER('text/plain', FALSE);
    OWA_UTIL.HTTP_HEADER_CLOSE;
    HTP.P('Image not found.');
END;
~'
  );

  ORDS.DEFINE_HANDLER(
    p_module_name => 'zwe',
    p_pattern => 'admin/accounts-profile-query',
    p_method => 'POST',
    p_source_type => ORDS.source_type_plsql,
    p_mimes_allowed => 'application/json',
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
    ZWE_ORDS_AUTH_SUBJECT_FROM_BODY(:body_text),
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
             EMAIL, PHONE, ADDRESS, PROFILE_IMAGE_URL, LATITUDE, LONGITUDE,
             VERIFICATION_STATUS, ACCOUNT_STATUS
        FROM (
          SELECT 'PROVIDER' ACCOUNT_TYPE, PROVIDER_ID ACCOUNT_ID,
                 BUSINESS_NAME NAME, BUSINESS_TYPE ACCOUNT_SUBTYPE, CONTACT_NAME,
                 EMAIL, PHONE, BUSINESS_ADDRESS ADDRESS, PROFILE_IMAGE_URL,
                 LATITUDE, LONGITUDE, VERIFICATION_STATUS, ACCOUNT_STATUS,
                 CREATED_AT
            FROM ZWE_PROVIDERS
           WHERE NOT EXISTS (
             SELECT 1 FROM ZWE_ACCOUNT_TOMBSTONES D
              WHERE D.ACCOUNT_TYPE = 'PROVIDER'
                AND D.ACCOUNT_ID = ZWE_PROVIDERS.PROVIDER_ID
           )
          UNION ALL
          SELECT 'CLIENT' ACCOUNT_TYPE, RECEIVER_ID ACCOUNT_ID,
                 DISPLAY_NAME NAME, RECEIVER_TYPE ACCOUNT_SUBTYPE, CONTACT_NAME,
                 EMAIL, PHONE, ADDRESS, PROFILE_IMAGE_URL,
                 LATITUDE, LONGITUDE, VERIFICATION_STATUS, ACCOUNT_STATUS,
                 CREATED_AT
            FROM ZWE_RECEIVERS
           WHERE NOT EXISTS (
             SELECT 1 FROM ZWE_ACCOUNT_TOMBSTONES D
              WHERE D.ACCOUNT_TYPE = 'CLIENT'
                AND D.ACCOUNT_ID = ZWE_RECEIVERS.RECEIVER_ID
           )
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
      APEX_JSON.WRITE('profile_image_url', R.PROFILE_IMAGE_URL);
      APEX_JSON.WRITE('latitude', R.LATITUDE);
      APEX_JSON.WRITE('longitude', R.LONGITUDE);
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
    IF L_ERROR_CODE IN (-20990, -20991, -20992, -20993) THEN
      :status_code := 401;
      WRITE_ERROR('A valid Oracle admin session is required.');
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
    p_pattern => 'admin/account-profile',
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
  L_ACCOUNT_ID NUMBER;
  L_NAME VARCHAR2(200);
  L_SUBTYPE VARCHAR2(40);
  L_CONTACT_NAME VARCHAR2(150);
  L_PHONE VARCHAR2(30);
  L_ADDRESS VARCHAR2(500);
  L_IMAGE_URL VARCHAR2(1000);
  L_PROFILE_IMAGE_BASE64 CLOB;
  L_PROFILE_IMAGE_TYPE VARCHAR2(100);
  L_IMAGE_KEY VARCHAR2(80);
  L_IMAGE_LENGTH PLS_INTEGER;
  L_IMAGE_OFFSET PLS_INTEGER := 1;
  L_IMAGE_CHUNK VARCHAR2(32764);
  L_IMAGE_RAW RAW(32767);
  L_IMAGE_DATA BLOB;
  L_LATITUDE NUMBER;
  L_LONGITUDE NUMBER;

  PROCEDURE SEND_JSON(P_BODY VARCHAR2) IS
  BEGIN
    OWA_UTIL.MIME_HEADER('application/json', FALSE);
    OWA_UTIL.HTTP_HEADER_CLOSE;
    HTP.P(P_BODY);
  END;

  PROCEDURE STORE_PROFILE_IMAGE IS
  BEGIN
    L_IMAGE_KEY := 'profile-upload-' || LOWER(RAWTOHEX(SYS_GUID()));
    INSERT INTO ZWE_DEMO_MEDIA(IMAGE_KEY, CONTENT_TYPE, IMAGE_DATA)
    VALUES(L_IMAGE_KEY, L_PROFILE_IMAGE_TYPE, EMPTY_BLOB())
    RETURNING IMAGE_DATA INTO L_IMAGE_DATA;

    L_IMAGE_LENGTH := DBMS_LOB.GETLENGTH(L_PROFILE_IMAGE_BASE64);
    L_IMAGE_OFFSET := 1;
    WHILE L_IMAGE_OFFSET <= L_IMAGE_LENGTH LOOP
      L_IMAGE_CHUNK := DBMS_LOB.SUBSTR(
        L_PROFILE_IMAGE_BASE64,
        32764,
        L_IMAGE_OFFSET
      );
      IF L_IMAGE_CHUNK IS NULL
         OR NOT REGEXP_LIKE(L_IMAGE_CHUNK, '^[A-Za-z0-9+/]*={0,2}$')
         OR (
           L_IMAGE_OFFSET + LENGTH(L_IMAGE_CHUNK) - 1 < L_IMAGE_LENGTH
           AND INSTR(L_IMAGE_CHUNK, '=') > 0
         ) THEN
        RAISE_APPLICATION_ERROR(-20753, 'Invalid profile photo encoding.');
      END IF;
      BEGIN
        L_IMAGE_RAW := UTL_ENCODE.BASE64_DECODE(
          UTL_RAW.CAST_TO_RAW(L_IMAGE_CHUNK)
        );
      EXCEPTION
        WHEN OTHERS THEN
          RAISE_APPLICATION_ERROR(-20753, 'Invalid profile photo encoding.');
      END;
      DBMS_LOB.WRITEAPPEND(
        L_IMAGE_DATA,
        UTL_RAW.LENGTH(L_IMAGE_RAW),
        L_IMAGE_RAW
      );
      L_IMAGE_OFFSET := L_IMAGE_OFFSET + LENGTH(L_IMAGE_CHUNK);
    END LOOP;

    IF DBMS_LOB.GETLENGTH(L_IMAGE_DATA) > 921600 THEN
      RAISE_APPLICATION_ERROR(-20753, 'Profile photo exceeds the size limit.');
    END IF;
    L_IMAGE_URL := '/api/oracle-media/' || L_IMAGE_KEY;
  END;
BEGIN
  J := JSON_OBJECT_T.PARSE(:body_text);
  ZWE_RESOLVE_AUTH_ACCOUNT(
    ZWE_ORDS_AUTH_SUBJECT_FROM_BODY(:body_text),
    L_ROLE,
    L_PROVIDER_ID,
    L_RECEIVER_ID
  );

  IF L_ROLE IS NULL OR L_ROLE <> 'ADMIN' THEN
    :status_code := 403;
    SEND_JSON('{"success":false,"message":"Administrator access required."}');
  ELSE
    L_ACCOUNT_TYPE := UPPER(TRIM(J.GET_STRING('accountType')));
    L_ACCOUNT_ID := J.GET_NUMBER('accountId');
    L_NAME := TRIM(J.GET_STRING('name'));
    L_SUBTYPE := UPPER(TRIM(J.GET_STRING('subType')));
    L_CONTACT_NAME := TRIM(J.GET_STRING('contactName'));
    L_PHONE := TRIM(J.GET_STRING('phone'));
    L_ADDRESS := TRIM(J.GET_STRING('address'));
    L_IMAGE_URL := TRIM(J.GET_STRING('profileImageUrl'));
    IF J.HAS('profileImageBase64') THEN
      L_PROFILE_IMAGE_BASE64 := J.GET_CLOB('profileImageBase64');
      L_PROFILE_IMAGE_TYPE := LOWER(TRIM(J.GET_STRING('profileImageContentType')));
    END IF;
    L_LATITUDE := J.GET_NUMBER('latitude');
    L_LONGITUDE := J.GET_NUMBER('longitude');

    IF L_ACCOUNT_TYPE IS NULL
       OR L_ACCOUNT_TYPE NOT IN ('PROVIDER', 'CLIENT')
       OR L_ACCOUNT_ID IS NULL THEN
      :status_code := 400;
      SEND_JSON('{"success":false,"message":"A valid account type and ID are required."}');
    ELSIF L_NAME IS NULL OR LENGTH(L_NAME) > 200
       OR LENGTH(L_CONTACT_NAME) > 150 OR LENGTH(L_PHONE) > 30
       OR L_ADDRESS IS NULL OR LENGTH(L_ADDRESS) > 500 THEN
      :status_code := 400;
      SEND_JSON('{"success":false,"message":"Check the name, contact, phone, and address fields."}');
    ELSIF (L_LATITUDE IS NULL AND L_LONGITUDE IS NOT NULL)
       OR (L_LATITUDE IS NOT NULL AND L_LONGITUDE IS NULL)
       OR L_LATITUDE NOT BETWEEN -90 AND 90
       OR L_LONGITUDE NOT BETWEEN -180 AND 180 THEN
      :status_code := 400;
      SEND_JSON('{"success":false,"message":"Enter valid coordinates, or leave both blank."}');
    ELSIF L_PROFILE_IMAGE_BASE64 IS NOT NULL AND (
      L_PROFILE_IMAGE_TYPE IS NULL
      OR L_PROFILE_IMAGE_TYPE <> 'image/jpeg'
      OR DBMS_LOB.GETLENGTH(L_PROFILE_IMAGE_BASE64) < 4
      OR DBMS_LOB.GETLENGTH(L_PROFILE_IMAGE_BASE64) > 1300000
      OR MOD(DBMS_LOB.GETLENGTH(L_PROFILE_IMAGE_BASE64), 4) <> 0
    ) THEN
      :status_code := 400;
      SEND_JSON('{"success":false,"message":"Upload a valid JPEG photo smaller than 900 KB."}');
    ELSIF L_PROFILE_IMAGE_BASE64 IS NULL
       AND J.HAS('profileImageContentType') THEN
      :status_code := 400;
      SEND_JSON('{"success":false,"message":"A photo content type requires an uploaded photo."}');
    ELSIF L_PROFILE_IMAGE_BASE64 IS NULL
       AND L_IMAGE_URL IS NOT NULL
       AND L_IMAGE_URL NOT IN (
      '/api/oracle-media/food-meal',
      '/api/oracle-media/food-trays',
      '/api/oracle-media/food-bread',
      '/api/oracle-media/food-loaf',
      '/api/oracle-media/food-harvest',
      '/api/oracle-media/food-vegetables',
      '/api/oracle-media/food-yogurt',
      '/api/oracle-media/profile-kitchen'
    )
       AND NOT REGEXP_LIKE(
         L_IMAGE_URL,
         '^/api/oracle-media/profile-upload-[0-9a-f]{32}$'
       ) THEN
      :status_code := 400;
      SEND_JSON('{"success":false,"message":"Choose an image stored in Oracle or leave the profile photo blank."}');
    ELSIF L_ACCOUNT_TYPE = 'PROVIDER' THEN
      IF L_SUBTYPE IS NULL
         OR L_SUBTYPE NOT IN ('HOTEL','RESTAURANT','BAKERY','SUPERMARKET','CAFE','OTHER')
         OR L_CONTACT_NAME IS NULL THEN
        :status_code := 400;
        SEND_JSON('{"success":false,"message":"Choose a valid provider type and contact name."}');
      ELSE
        IF L_PROFILE_IMAGE_BASE64 IS NOT NULL THEN
          STORE_PROFILE_IMAGE;
        END IF;

        UPDATE ZWE_PROVIDERS
           SET BUSINESS_NAME = L_NAME,
               BUSINESS_TYPE = L_SUBTYPE,
               CONTACT_NAME = L_CONTACT_NAME,
               PHONE = L_PHONE,
               BUSINESS_ADDRESS = L_ADDRESS,
               PROFILE_IMAGE_URL = L_IMAGE_URL,
               LATITUDE = L_LATITUDE,
               LONGITUDE = L_LONGITUDE,
               UPDATED_AT = SYSTIMESTAMP
         WHERE PROVIDER_ID = L_ACCOUNT_ID;
        IF SQL%ROWCOUNT = 0 THEN
           ROLLBACK;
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
      IF L_PROFILE_IMAGE_BASE64 IS NOT NULL THEN
        STORE_PROFILE_IMAGE;
      END IF;

      UPDATE ZWE_RECEIVERS
         SET DISPLAY_NAME = L_NAME,
             RECEIVER_TYPE = L_SUBTYPE,
             CONTACT_NAME = L_CONTACT_NAME,
             PHONE = L_PHONE,
             ADDRESS = L_ADDRESS,
             PROFILE_IMAGE_URL = L_IMAGE_URL,
             LATITUDE = L_LATITUDE,
             LONGITUDE = L_LONGITUDE,
             UPDATED_AT = SYSTIMESTAMP
       WHERE RECEIVER_ID = L_ACCOUNT_ID;
      IF SQL%ROWCOUNT = 0 THEN
         ROLLBACK;
        :status_code := 404;
        SEND_JSON('{"success":false,"message":"Client account not found."}');
      ELSE
        COMMIT;
        SEND_JSON('{"success":true}');
      END IF;
    END IF;
  END IF;
EXCEPTION
  WHEN OTHERS THEN
    ROLLBACK;
    IF SQLCODE = -20753 THEN
      :status_code := 400;
      SEND_JSON('{"success":false,"message":"Upload a valid JPEG photo smaller than 900 KB."}');
    ELSIF SQLCODE IN (-20990, -20991, -20992, -20993) THEN
      :status_code := 401;
      SEND_JSON('{"success":false,"message":"A valid Oracle admin session is required."}');
    ELSIF SQLCODE = -20001 THEN
      :status_code := 403;
      SEND_JSON('{"success":false,"message":"Administrator access required."}');
    ELSE
      :status_code := 500;
      SEND_JSON('{"success":false,"message":"Oracle could not update the account profile."}');
    END IF;
END;
~'
  );

  ORDS.DEFINE_HANDLER(
    p_module_name => 'zwe',
    p_pattern => 'admin/transactions-query',
    p_method => 'POST',
    p_source_type => ORDS.source_type_plsql,
    p_mimes_allowed => 'application/json',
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
    ZWE_ORDS_AUTH_SUBJECT_FROM_BODY(:body_text),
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
      SELECT EVENT_ID, EVENT_TYPE, FOOD_NAME, PROVIDER_NAME, CLIENT_NAME,
             QUANTITY_KG, TOTAL_AMOUNT, CURRENCY_CODE, STATUS,
             PAYMENT_STATUS, EVENT_TIME, IMAGE_URL
        FROM (
          SELECT 'L:' || TO_CHAR(F.FOOD_ID) EVENT_ID,
                 'LISTING' EVENT_TYPE,
                 F.FOOD_NAME,
                 CASE
                   WHEN EXISTS (
                     SELECT 1 FROM ZWE_ACCOUNT_TOMBSTONES D
                      WHERE D.ACCOUNT_TYPE = 'PROVIDER'
                        AND D.ACCOUNT_ID = P.PROVIDER_ID
                   ) THEN 'Deleted account'
                   ELSE P.BUSINESS_NAME
                 END PROVIDER_NAME,
                 CAST(NULL AS VARCHAR2(200)) CLIENT_NAME,
                 F.TOTAL_QUANTITY_KG QUANTITY_KG,
                 CAST(NULL AS NUMBER) TOTAL_AMOUNT,
                 F.CURRENCY_CODE,
                 F.LISTING_STATUS STATUS,
                 CAST(NULL AS VARCHAR2(20)) PAYMENT_STATUS,
                 F.CREATED_AT EVENT_TIME,
                 F.FOOD_IMAGE_URL IMAGE_URL
            FROM ZWE_FOOD_ITEMS F
            JOIN ZWE_PROVIDERS P ON P.PROVIDER_ID = F.PROVIDER_ID
          UNION ALL
          SELECT 'C:' || TO_CHAR(C.CLAIM_ID) EVENT_ID,
                 'CLAIM' EVENT_TYPE,
                 F.FOOD_NAME,
                 CASE
                   WHEN EXISTS (
                     SELECT 1 FROM ZWE_ACCOUNT_TOMBSTONES D
                      WHERE D.ACCOUNT_TYPE = 'PROVIDER'
                        AND D.ACCOUNT_ID = P.PROVIDER_ID
                   ) THEN 'Deleted account'
                   ELSE P.BUSINESS_NAME
                 END PROVIDER_NAME,
                 CASE
                   WHEN EXISTS (
                     SELECT 1 FROM ZWE_ACCOUNT_TOMBSTONES D
                      WHERE D.ACCOUNT_TYPE = 'CLIENT'
                        AND D.ACCOUNT_ID = R.RECEIVER_ID
                   ) THEN 'Deleted account'
                   ELSE R.DISPLAY_NAME
                 END CLIENT_NAME,
                 C.QUANTITY_CLAIMED_KG QUANTITY_KG,
                 C.TOTAL_PRICE TOTAL_AMOUNT,
                 C.CURRENCY_CODE,
                 C.CLAIM_STATUS STATUS,
                 PAY.PAYMENT_STATUS,
                 C.CLAIMED_AT EVENT_TIME,
                 F.FOOD_IMAGE_URL IMAGE_URL
            FROM ZWE_CLAIMS C
            JOIN ZWE_FOOD_ITEMS F ON F.FOOD_ID = C.FOOD_ID
            JOIN ZWE_PROVIDERS P ON P.PROVIDER_ID = F.PROVIDER_ID
            JOIN ZWE_RECEIVERS R ON R.RECEIVER_ID = C.RECEIVER_ID
            LEFT JOIN ZWE_PAYMENTS PAY ON PAY.CLAIM_ID = C.CLAIM_ID
        )
       ORDER BY EVENT_TIME DESC, EVENT_ID
    ) LOOP
      APEX_JSON.OPEN_OBJECT;
      APEX_JSON.WRITE('event_id', R.EVENT_ID);
      APEX_JSON.WRITE('event_type', R.EVENT_TYPE);
      APEX_JSON.WRITE('food_name', R.FOOD_NAME);
      APEX_JSON.WRITE('provider_name', R.PROVIDER_NAME);
      APEX_JSON.WRITE('client_name', R.CLIENT_NAME);
      APEX_JSON.WRITE('quantity_kg', R.QUANTITY_KG);
      APEX_JSON.WRITE('total_amount', R.TOTAL_AMOUNT);
      APEX_JSON.WRITE('currency_code', R.CURRENCY_CODE);
      APEX_JSON.WRITE('status', R.STATUS);
      APEX_JSON.WRITE('payment_status', R.PAYMENT_STATUS);
      APEX_JSON.WRITE('occurred_at', TO_CHAR(R.EVENT_TIME, 'YYYY-MM-DD"T"HH24:MI:SS'));
      APEX_JSON.WRITE('image_url', R.IMAGE_URL);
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
    IF L_ERROR_CODE IN (-20990, -20991, -20992, -20993) THEN
      :status_code := 401;
      WRITE_ERROR('A valid Oracle admin session is required.');
    ELSIF L_ERROR_CODE = -20001 THEN
      :status_code := 403;
      WRITE_ERROR('The token subject is not linked to an active ZWE account.');
    ELSE
      :status_code := 500;
      WRITE_ERROR('Oracle could not load admin transactions.');
    END IF;
END;
~'
  );

  ORDS.DEFINE_HANDLER(
    p_module_name => 'zwe',
    p_pattern => 'admin/account-delete',
    p_method => 'POST',
    p_source_type => ORDS.source_type_plsql,
    p_mimes_allowed => 'application/json',
    p_source => q'~
DECLARE
  J JSON_OBJECT_T;
  L_ROLE VARCHAR2(20);
  L_AUTH_PROVIDER_ID NUMBER;
  L_AUTH_RECEIVER_ID NUMBER;
  L_ACCOUNT_TYPE VARCHAR2(20);
  L_ACCOUNT_ID NUMBER;
  L_EXISTS PLS_INTEGER;
  L_ERROR_CODE NUMBER;

  PROCEDURE SEND_JSON(P_BODY VARCHAR2) IS
  BEGIN
    OWA_UTIL.MIME_HEADER('application/json', FALSE);
    OWA_UTIL.HTTP_HEADER_CLOSE;
    HTP.P(P_BODY);
  END;

  PROCEDURE RESTORE_AND_CANCEL_CLAIM(
    P_CLAIM_ID NUMBER,
    P_FOOD_ID NUMBER,
    P_QUANTITY NUMBER
  ) IS
  BEGIN
    UPDATE ZWE_FOOD_ITEMS
       SET REMAINING_QUANTITY_KG =
             LEAST(TOTAL_QUANTITY_KG, REMAINING_QUANTITY_KG + P_QUANTITY),
           LISTING_STATUS =
             CASE
               WHEN LISTING_STATUS IN ('AVAILABLE', 'PARTIALLY_CLAIMED', 'FULLY_CLAIMED')
                AND COLLECTION_DEADLINE > ZWE_NOW
               THEN CASE
                      WHEN REMAINING_QUANTITY_KG + P_QUANTITY >= TOTAL_QUANTITY_KG
                      THEN 'AVAILABLE'
                      ELSE 'PARTIALLY_CLAIMED'
                    END
               ELSE LISTING_STATUS
             END
     WHERE FOOD_ID = P_FOOD_ID;

    UPDATE ZWE_CLAIMS
       SET CLAIM_STATUS = 'CANCELLED'
     WHERE CLAIM_ID = P_CLAIM_ID
       AND CLAIM_STATUS = 'RESERVED';
  END;
BEGIN
  J := JSON_OBJECT_T.PARSE(:body_text);
  ZWE_RESOLVE_AUTH_ACCOUNT(
    ZWE_ORDS_AUTH_SUBJECT_FROM_BODY(:body_text),
    L_ROLE,
    L_AUTH_PROVIDER_ID,
    L_AUTH_RECEIVER_ID
  );

  IF L_ROLE IS NULL OR L_ROLE <> 'ADMIN' THEN
    :status_code := 403;
    SEND_JSON('{"success":false,"message":"Administrator access required."}');
  ELSE
    L_ACCOUNT_TYPE := UPPER(TRIM(J.GET_STRING('accountType')));
    L_ACCOUNT_ID := J.GET_NUMBER('accountId');

    IF L_ACCOUNT_TYPE IS NULL
       OR L_ACCOUNT_TYPE NOT IN ('PROVIDER', 'CLIENT')
       OR L_ACCOUNT_ID IS NULL THEN
      :status_code := 400;
      SEND_JSON('{"success":false,"message":"A valid account type and ID are required."}');
    ELSE
      SELECT COUNT(*)
        INTO L_EXISTS
        FROM ZWE_ACCOUNT_TOMBSTONES
       WHERE ACCOUNT_TYPE = L_ACCOUNT_TYPE
         AND ACCOUNT_ID = L_ACCOUNT_ID;

      IF L_EXISTS > 0 THEN
        :status_code := 409;
        SEND_JSON('{"success":false,"message":"This account has already been deleted."}');
      ELSIF L_ACCOUNT_TYPE = 'PROVIDER' THEN
        SELECT PROVIDER_ID
          INTO L_AUTH_PROVIDER_ID
          FROM ZWE_PROVIDERS
         WHERE PROVIDER_ID = L_ACCOUNT_ID
         FOR UPDATE;

        FOR FOOD_ROW IN (
          SELECT FOOD_ID
            FROM ZWE_FOOD_ITEMS
           WHERE PROVIDER_ID = L_ACCOUNT_ID
           FOR UPDATE
        ) LOOP
          NULL;
        END LOOP;

        FOR CLAIM_ROW IN (
          SELECT C.CLAIM_ID, C.FOOD_ID, C.QUANTITY_CLAIMED_KG
            FROM ZWE_CLAIMS C
            JOIN ZWE_FOOD_ITEMS F ON F.FOOD_ID = C.FOOD_ID
           WHERE F.PROVIDER_ID = L_ACCOUNT_ID
             AND C.CLAIM_STATUS = 'RESERVED'
           FOR UPDATE OF C.CLAIM_STATUS
        ) LOOP
          RESTORE_AND_CANCEL_CLAIM(
            CLAIM_ROW.CLAIM_ID,
            CLAIM_ROW.FOOD_ID,
            CLAIM_ROW.QUANTITY_CLAIMED_KG
          );
        END LOOP;

        INSERT INTO ZWE_ACCOUNT_TOMBSTONES(ACCOUNT_TYPE, ACCOUNT_ID)
        VALUES ('PROVIDER', L_ACCOUNT_ID);

        UPDATE ZWE_FOOD_ITEMS
           SET LISTING_STATUS = 'CANCELLED'
         WHERE PROVIDER_ID = L_ACCOUNT_ID
           AND LISTING_STATUS IN ('AVAILABLE', 'PARTIALLY_CLAIMED');

        UPDATE ZWE_PROVIDERS
           SET BUSINESS_NAME = 'Deleted account',
               CONTACT_NAME = 'Deleted account',
               EMAIL = 'deleted-provider-' || TO_CHAR(L_ACCOUNT_ID) || '@deleted.invalid',
               PHONE = NULL,
               BUSINESS_ADDRESS = 'Account removed',
               PROFILE_IMAGE_URL = NULL,
               LATITUDE = NULL,
               LONGITUDE = NULL,
               ACCOUNT_STATUS = 'INACTIVE',
               UPDATED_AT = SYSTIMESTAMP
         WHERE PROVIDER_ID = L_ACCOUNT_ID;

        DELETE FROM ZWE_DEMO_CREDENTIALS WHERE PROVIDER_ID = L_ACCOUNT_ID;
        DELETE FROM ZWE_USER_ACCOUNTS WHERE PROVIDER_ID = L_ACCOUNT_ID;
      ELSE
        SELECT RECEIVER_ID
          INTO L_AUTH_RECEIVER_ID
          FROM ZWE_RECEIVERS
         WHERE RECEIVER_ID = L_ACCOUNT_ID
         FOR UPDATE;

        FOR CLAIM_ROW IN (
          SELECT CLAIM_ID, FOOD_ID, QUANTITY_CLAIMED_KG
            FROM ZWE_CLAIMS
           WHERE RECEIVER_ID = L_ACCOUNT_ID
             AND CLAIM_STATUS = 'RESERVED'
           FOR UPDATE
        ) LOOP
          RESTORE_AND_CANCEL_CLAIM(
            CLAIM_ROW.CLAIM_ID,
            CLAIM_ROW.FOOD_ID,
            CLAIM_ROW.QUANTITY_CLAIMED_KG
          );
        END LOOP;

        INSERT INTO ZWE_ACCOUNT_TOMBSTONES(ACCOUNT_TYPE, ACCOUNT_ID)
        VALUES ('CLIENT', L_ACCOUNT_ID);

        UPDATE ZWE_RECEIVERS
           SET DISPLAY_NAME = 'Deleted account',
               CONTACT_NAME = 'Deleted account',
               EMAIL = 'deleted-client-' || TO_CHAR(L_ACCOUNT_ID) || '@deleted.invalid',
               PHONE = NULL,
               ADDRESS = 'Account removed',
               PROFILE_IMAGE_URL = NULL,
               LATITUDE = NULL,
               LONGITUDE = NULL,
               ACCOUNT_STATUS = 'INACTIVE',
               UPDATED_AT = SYSTIMESTAMP
         WHERE RECEIVER_ID = L_ACCOUNT_ID;

        DELETE FROM ZWE_DEMO_CREDENTIALS WHERE RECEIVER_ID = L_ACCOUNT_ID;
        DELETE FROM ZWE_USER_ACCOUNTS WHERE RECEIVER_ID = L_ACCOUNT_ID;
      END IF;

      COMMIT;
      SEND_JSON('{"success":true}');
    END IF;
  END IF;
EXCEPTION
  WHEN NO_DATA_FOUND THEN
    ROLLBACK;
    :status_code := 404;
    SEND_JSON('{"success":false,"message":"Account not found."}');
  WHEN OTHERS THEN
    L_ERROR_CODE := SQLCODE;
    ROLLBACK;
    IF L_ERROR_CODE IN (-20990, -20991, -20992, -20993) THEN
      :status_code := 401;
      SEND_JSON('{"success":false,"message":"A valid Oracle admin session is required."}');
    ELSIF L_ERROR_CODE = -20001 THEN
      :status_code := 403;
      SEND_JSON('{"success":false,"message":"Administrator access required."}');
    ELSE
      :status_code := 500;
      SEND_JSON('{"success":false,"message":"Oracle could not delete the account."}');
    END IF;
END;
~'
  );

  ORDS.DEFINE_HANDLER(
    p_module_name => 'zwe',
    p_pattern => 'auth/login',
    p_method => 'POST',
    p_source_type => ORDS.source_type_plsql,
    p_mimes_allowed => 'application/json',
    p_source => q'~
DECLARE
  J JSON_OBJECT_T;
  V_EMAIL VARCHAR2(320);
  V_PASSWORD VARCHAR2(4000);
  V_OK NUMBER;
  V_ROLE VARCHAR2(20);
  V_PROVIDER_ID NUMBER;
  V_RECEIVER_ID NUMBER;
  V_VERIFY VARCHAR2(20);
  V_STATUS VARCHAR2(20);
  V_TOKEN VARCHAR2(1000);
  V_NAME VARCHAR2(200);
  V_PROFILE_IMAGE_URL VARCHAR2(1000);
BEGIN
  J := JSON_OBJECT_T.PARSE(:body_text);
  V_EMAIL := LOWER(TRIM(J.GET_STRING('email')));
  V_PASSWORD := J.GET_STRING('password');

  ZWE_DEMO_LOGIN(
    V_EMAIL, V_PASSWORD, V_OK, V_ROLE, V_PROVIDER_ID, V_RECEIVER_ID,
    V_VERIFY, V_STATUS
  );

  IF V_OK = 1 THEN
    V_TOKEN := ZWE_ISSUE_TOKEN(V_EMAIL);
    IF V_ROLE = 'PROVIDER' THEN
      SELECT BUSINESS_NAME, PROFILE_IMAGE_URL
        INTO V_NAME, V_PROFILE_IMAGE_URL
        FROM ZWE_PROVIDERS WHERE PROVIDER_ID = V_PROVIDER_ID;
    ELSIF V_ROLE = 'RECEIVER' THEN
      SELECT DISPLAY_NAME, PROFILE_IMAGE_URL
        INTO V_NAME, V_PROFILE_IMAGE_URL
        FROM ZWE_RECEIVERS WHERE RECEIVER_ID = V_RECEIVER_ID;
    ELSE
      V_NAME := 'Administrator';
    END IF;
  END IF;

  OWA_UTIL.MIME_HEADER('application/json', FALSE);
  HTP.P('Cache-Control: no-store');
  OWA_UTIL.HTTP_HEADER_CLOSE;

  IF V_OK <> 1 THEN
    :status_code := 401;
    HTP.P('{"success":false,"message":"Invalid email or password."}');
  ELSE
    HTP.P(JSON_OBJECT(
      'success' VALUE TRUE,
      'role' VALUE V_ROLE,
      'name' VALUE V_NAME,
      'profileImageUrl' VALUE V_PROFILE_IMAGE_URL,
      'providerId' VALUE V_PROVIDER_ID,
      'receiverId' VALUE V_RECEIVER_ID,
      'verificationStatus' VALUE V_VERIFY,
      'accountStatus' VALUE V_STATUS,
      'token' VALUE V_TOKEN
    ));
  END IF;
EXCEPTION
  WHEN OTHERS THEN
    :status_code := 400;
    OWA_UTIL.MIME_HEADER('application/json', FALSE);
    OWA_UTIL.HTTP_HEADER_CLOSE;
    HTP.P('{"success":false,"message":"Invalid login request. Check the ORDS handler and database objects."}');
END;
~'
  );

  COMMIT;
END;
/
