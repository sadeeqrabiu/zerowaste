-- Replaces the admin/account-profile handler with Oracle BLOB photo upload support.
-- Run as WKSP_ZEROWASTEEXCHANGE after the v6 showcase patch.
-- Profile photos are resized by the app and stored in ZWE_DEMO_MEDIA.

SET DEFINE OFF
WHENEVER SQLERROR EXIT SQL.SQLCODE ROLLBACK

BEGIN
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
END;
/
COMMIT;
