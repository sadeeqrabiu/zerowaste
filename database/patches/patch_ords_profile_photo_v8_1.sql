-- Adds owner-only profile photo uploads and Oracle-stored listing photos for v6.
-- Run as the ORDS-enabled schema owner after the v6 media table has been installed.
-- The account ID is resolved from the authenticated ORDS token, never from the browser.

SET DEFINE OFF
WHENEVER SQLERROR EXIT SQL.SQLCODE ROLLBACK

BEGIN
  ORDS.DEFINE_TEMPLATE(
    p_module_name => 'zwe',
    p_pattern => 'profile/photo',
    p_comments => 'Upload a profile photo for the authenticated provider or receiver'
  );
  ORDS.DEFINE_TEMPLATE(
    p_module_name => 'zwe',
    p_pattern => 'provider/me/listings',
    p_comments => 'Provider-owned listings'
  );

  ORDS.DEFINE_HANDLER(
    p_module_name => 'zwe',
    p_pattern => 'profile/photo',
    p_method => 'POST',
    p_source_type => ORDS.source_type_plsql,
    p_mimes_allowed => 'application/json',
    p_source => q'~
DECLARE
  J JSON_OBJECT_T;
  L_ROLE VARCHAR2(20);
  L_PROVIDER_ID NUMBER;
  L_RECEIVER_ID NUMBER;
  L_PROFILE_IMAGE_BASE64 CLOB;
  L_PROFILE_IMAGE_TYPE VARCHAR2(100);
  L_IMAGE_KEY VARCHAR2(80);
  L_IMAGE_URL VARCHAR2(1000);
  L_IMAGE_LENGTH PLS_INTEGER;
  L_IMAGE_OFFSET PLS_INTEGER := 1;
  L_IMAGE_CHUNK VARCHAR2(32764);
  L_IMAGE_RAW RAW(32767);
  L_IMAGE_DATA BLOB;

  PROCEDURE SEND_JSON(P_BODY VARCHAR2) IS
  BEGIN
    OWA_UTIL.MIME_HEADER('application/json', FALSE);
    OWA_UTIL.HTTP_HEADER_CLOSE;
    HTP.P(P_BODY);
  END;
BEGIN
  ZWE_RESOLVE_AUTH_ACCOUNT(
    ZWE_ORDS_AUTH_SUBJECT_FROM_BODY(:body_text),
    L_ROLE,
    L_PROVIDER_ID,
    L_RECEIVER_ID
  );

  IF L_ROLE IS NULL OR L_ROLE NOT IN ('PROVIDER', 'RECEIVER') THEN
    :status_code := 403;
    SEND_JSON('{"success":false,"message":"Provider or client access required."}');
    RETURN;
  END IF;

  J := JSON_OBJECT_T.PARSE(:body_text);
  L_PROFILE_IMAGE_BASE64 := J.GET_CLOB('profileImageBase64');
  L_PROFILE_IMAGE_TYPE := LOWER(TRIM(J.GET_STRING('profileImageContentType')));
  IF L_PROFILE_IMAGE_BASE64 IS NULL
     OR L_PROFILE_IMAGE_TYPE <> 'image/jpeg'
     OR DBMS_LOB.GETLENGTH(L_PROFILE_IMAGE_BASE64) < 4
     OR DBMS_LOB.GETLENGTH(L_PROFILE_IMAGE_BASE64) > 1300000
     OR MOD(DBMS_LOB.GETLENGTH(L_PROFILE_IMAGE_BASE64), 4) <> 0 THEN
    :status_code := 400;
    SEND_JSON('{"success":false,"message":"Upload a valid JPEG photo smaller than 900 KB."}');
    RETURN;
  END IF;

  L_IMAGE_KEY := 'profile-upload-' || LOWER(RAWTOHEX(SYS_GUID()));
  INSERT INTO ZWE_DEMO_MEDIA(IMAGE_KEY, CONTENT_TYPE, IMAGE_DATA)
  VALUES(L_IMAGE_KEY, 'image/jpeg', EMPTY_BLOB())
  RETURNING IMAGE_DATA INTO L_IMAGE_DATA;

  L_IMAGE_LENGTH := DBMS_LOB.GETLENGTH(L_PROFILE_IMAGE_BASE64);
  WHILE L_IMAGE_OFFSET <= L_IMAGE_LENGTH LOOP
    L_IMAGE_CHUNK := DBMS_LOB.SUBSTR(L_PROFILE_IMAGE_BASE64, 32764, L_IMAGE_OFFSET);
    IF L_IMAGE_CHUNK IS NULL
       OR NOT REGEXP_LIKE(L_IMAGE_CHUNK, '^[A-Za-z0-9+/]*={0,2}$')
       OR (
         L_IMAGE_OFFSET + LENGTH(L_IMAGE_CHUNK) - 1 < L_IMAGE_LENGTH
         AND INSTR(L_IMAGE_CHUNK, '=') > 0
       ) THEN
      RAISE_APPLICATION_ERROR(-20753, 'Invalid profile photo encoding.');
    END IF;
    BEGIN
      L_IMAGE_RAW := UTL_ENCODE.BASE64_DECODE(UTL_RAW.CAST_TO_RAW(L_IMAGE_CHUNK));
    EXCEPTION
      WHEN OTHERS THEN
        RAISE_APPLICATION_ERROR(-20753, 'Invalid profile photo encoding.');
    END;
    DBMS_LOB.WRITEAPPEND(L_IMAGE_DATA, UTL_RAW.LENGTH(L_IMAGE_RAW), L_IMAGE_RAW);
    L_IMAGE_OFFSET := L_IMAGE_OFFSET + LENGTH(L_IMAGE_CHUNK);
  END LOOP;

  IF DBMS_LOB.GETLENGTH(L_IMAGE_DATA) > 921600
     OR DBMS_LOB.SUBSTR(L_IMAGE_DATA, 3, 1) <> HEXTORAW('FFD8FF') THEN
    RAISE_APPLICATION_ERROR(-20753, 'Invalid JPEG profile photo.');
  END IF;

  L_IMAGE_URL := '/api/oracle-media/' || L_IMAGE_KEY;
  IF L_ROLE = 'PROVIDER' THEN
    UPDATE ZWE_PROVIDERS
       SET PROFILE_IMAGE_URL = L_IMAGE_URL,
           UPDATED_AT = SYSTIMESTAMP
     WHERE PROVIDER_ID = L_PROVIDER_ID;
  ELSE
    UPDATE ZWE_RECEIVERS
       SET PROFILE_IMAGE_URL = L_IMAGE_URL,
           UPDATED_AT = SYSTIMESTAMP
     WHERE RECEIVER_ID = L_RECEIVER_ID;
  END IF;

  IF SQL%ROWCOUNT = 0 THEN
    ROLLBACK;
    :status_code := 404;
    SEND_JSON('{"success":false,"message":"Account profile not found."}');
    RETURN;
  END IF;
  COMMIT;
  SEND_JSON(JSON_OBJECT('success' VALUE TRUE, 'profileImageUrl' VALUE L_IMAGE_URL));
EXCEPTION
  WHEN OTHERS THEN
    ROLLBACK;
    IF SQLCODE = -20753 THEN
      :status_code := 400;
      SEND_JSON('{"success":false,"message":"Upload a valid JPEG photo smaller than 900 KB."}');
    ELSIF SQLCODE IN (-20990, -20991, -20992, -20993) THEN
      :status_code := 401;
      SEND_JSON('{"success":false,"message":"A valid Oracle session is required."}');
    ELSE
      :status_code := 500;
      SEND_JSON('{"success":false,"message":"Oracle could not update the profile photo."}');
    END IF;
END;
~'
  );

  ORDS.DEFINE_HANDLER(
    p_module_name => 'zwe',
    p_pattern => 'provider/me/listings',
    p_method => 'POST',
    p_source_type => ORDS.source_type_plsql,
    p_mimes_allowed => 'application/json',
    p_source => q'~
DECLARE
  J JSON_OBJECT_T;
  L_ROLE VARCHAR2(20);
  L_PROVIDER_ID NUMBER;
  L_RECEIVER_ID NUMBER;
  L_FOOD_ID NUMBER;
  L_IMAGE_URL VARCHAR2(1000);
  L_IMAGE_BASE64 CLOB;
  L_IMAGE_TYPE VARCHAR2(100);
  L_IMAGE_KEY VARCHAR2(80);
  L_IMAGE_LENGTH PLS_INTEGER;
  L_IMAGE_OFFSET PLS_INTEGER := 1;
  L_IMAGE_CHUNK VARCHAR2(32764);
  L_IMAGE_RAW RAW(32767);
  L_IMAGE_DATA BLOB;

  PROCEDURE SEND_JSON(P_BODY VARCHAR2) IS
  BEGIN
    OWA_UTIL.MIME_HEADER('application/json', FALSE);
    OWA_UTIL.HTTP_HEADER_CLOSE;
    HTP.P(P_BODY);
  END;
BEGIN
  ZWE_RESOLVE_AUTH_ACCOUNT(
    ZWE_ORDS_AUTH_SUBJECT_FROM_BODY(:body_text),
    L_ROLE,
    L_PROVIDER_ID,
    L_RECEIVER_ID
  );
  IF L_ROLE IS NULL OR L_ROLE <> 'PROVIDER' OR L_PROVIDER_ID IS NULL THEN
    :status_code := 403;
    SEND_JSON('{"success":false,"message":"Provider access required."}');
    RETURN;
  END IF;

  J := JSON_OBJECT_T.PARSE(:body_text);
  L_IMAGE_URL := TRIM(J.GET_STRING('food_image_url'));
  IF J.HAS('food_image_base64') THEN
    L_IMAGE_BASE64 := J.GET_CLOB('food_image_base64');
    L_IMAGE_TYPE := LOWER(TRIM(J.GET_STRING('food_image_content_type')));
  END IF;

  IF L_IMAGE_BASE64 IS NOT NULL AND (
       L_IMAGE_TYPE <> 'image/jpeg'
       OR DBMS_LOB.GETLENGTH(L_IMAGE_BASE64) < 4
       OR DBMS_LOB.GETLENGTH(L_IMAGE_BASE64) > 1300000
       OR MOD(DBMS_LOB.GETLENGTH(L_IMAGE_BASE64), 4) <> 0
     ) THEN
    :status_code := 400;
    SEND_JSON('{"success":false,"message":"Upload a valid JPEG photo smaller than 900 KB."}');
    RETURN;
  ELSIF L_IMAGE_BASE64 IS NULL AND J.HAS('food_image_content_type') THEN
    :status_code := 400;
    SEND_JSON('{"success":false,"message":"A photo content type requires an uploaded photo."}');
    RETURN;
  ELSIF L_IMAGE_BASE64 IS NULL
     AND L_IMAGE_URL IS NOT NULL
     AND NOT REGEXP_LIKE(L_IMAGE_URL, '^/api/oracle-media/[A-Za-z0-9-]+$') THEN
    :status_code := 400;
    SEND_JSON('{"success":false,"message":"Food photos must be stored in Oracle."}');
    RETURN;
  END IF;

  IF L_IMAGE_BASE64 IS NOT NULL THEN
    L_IMAGE_KEY := 'food-upload-' || LOWER(RAWTOHEX(SYS_GUID()));
    INSERT INTO ZWE_DEMO_MEDIA(IMAGE_KEY, CONTENT_TYPE, IMAGE_DATA)
    VALUES(L_IMAGE_KEY, 'image/jpeg', EMPTY_BLOB())
    RETURNING IMAGE_DATA INTO L_IMAGE_DATA;

    L_IMAGE_LENGTH := DBMS_LOB.GETLENGTH(L_IMAGE_BASE64);
    WHILE L_IMAGE_OFFSET <= L_IMAGE_LENGTH LOOP
      L_IMAGE_CHUNK := DBMS_LOB.SUBSTR(L_IMAGE_BASE64, 32764, L_IMAGE_OFFSET);
      IF L_IMAGE_CHUNK IS NULL
         OR NOT REGEXP_LIKE(L_IMAGE_CHUNK, '^[A-Za-z0-9+/]*={0,2}$')
         OR (
           L_IMAGE_OFFSET + LENGTH(L_IMAGE_CHUNK) - 1 < L_IMAGE_LENGTH
           AND INSTR(L_IMAGE_CHUNK, '=') > 0
         ) THEN
        RAISE_APPLICATION_ERROR(-20753, 'Invalid food photo encoding.');
      END IF;
      BEGIN
        L_IMAGE_RAW := UTL_ENCODE.BASE64_DECODE(UTL_RAW.CAST_TO_RAW(L_IMAGE_CHUNK));
      EXCEPTION
        WHEN OTHERS THEN
          RAISE_APPLICATION_ERROR(-20753, 'Invalid food photo encoding.');
      END;
      DBMS_LOB.WRITEAPPEND(L_IMAGE_DATA, UTL_RAW.LENGTH(L_IMAGE_RAW), L_IMAGE_RAW);
      L_IMAGE_OFFSET := L_IMAGE_OFFSET + LENGTH(L_IMAGE_CHUNK);
    END LOOP;

    IF DBMS_LOB.GETLENGTH(L_IMAGE_DATA) > 921600
       OR DBMS_LOB.SUBSTR(L_IMAGE_DATA, 3, 1) <> HEXTORAW('FFD8FF') THEN
      RAISE_APPLICATION_ERROR(-20753, 'Invalid JPEG food photo.');
    END IF;
    L_IMAGE_URL := '/api/oracle-media/' || L_IMAGE_KEY;
  END IF;

  ZWE_CREATE_LISTING(
    L_PROVIDER_ID,
    J.GET_STRING('food_name'),
    J.GET_STRING('food_category'),
    J.GET_CLOB('description'),
    L_IMAGE_URL,
    J.GET_NUMBER('quantity_kg'),
    J.GET_STRING('listing_type'),
    NVL(J.GET_NUMBER('price_per_kg'), 0),
    J.GET_STRING('allergens'),
    J.GET_STRING('food_safety_notes'),
    CASE
      WHEN J.GET_STRING('best_before_date') IS NOT NULL
      THEN TO_DATE(J.GET_STRING('best_before_date'), 'YYYY-MM-DD')
    END,
    J.GET_STRING('collection_address'),
    J.GET_NUMBER('latitude'),
    J.GET_NUMBER('longitude'),
    TO_TIMESTAMP(
      REPLACE(SUBSTR(J.GET_STRING('collection_deadline'), 1, 19), ' ', 'T'),
      'YYYY-MM-DD"T"HH24:MI:SS'
    ),
    L_FOOD_ID
  );
  COMMIT;
  :status_code := 201;
  SEND_JSON(JSON_OBJECT(
    'food_id' VALUE L_FOOD_ID,
    'listing_status' VALUE 'AVAILABLE',
    'food_image_url' VALUE L_IMAGE_URL
  ));
EXCEPTION
  WHEN OTHERS THEN
    ROLLBACK;
    IF SQLCODE = -20753 THEN
      :status_code := 400;
      SEND_JSON('{"success":false,"message":"Upload a valid JPEG photo smaller than 900 KB."}');
    ELSE
      RAISE;
    END IF;
END;
~'
  );
END;
/
COMMIT;
