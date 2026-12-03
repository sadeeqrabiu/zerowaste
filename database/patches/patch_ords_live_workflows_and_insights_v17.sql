-- Zero Waste Exchange V17 live-workflow and impact-data patch.
-- Re-registers body-token provider listing/dashboard/pickup handlers, adds
-- provider listing edit/cancel and receiver claim-history handlers, exposes
-- provider business type in the public food feed, and fixes locality/factor
-- provenance. It does not delete or recreate accounts, listings, or claims.
--
-- Prerequisites: base schema/procedures, V5 body-token authentication helper,
-- V6 ZWE_DEMO_MEDIA table, and V15 derived-insight/factor endpoints.
-- This patch includes the V16 provider-dashboard and pickup handlers; V16
-- need not be run separately.
-- Upload this new filename in SQL Workshop; do not replace older patch files.

SET DEFINE OFF
WHENEVER SQLERROR EXIT SQL.SQLCODE ROLLBACK

CREATE OR REPLACE PROCEDURE ZWE_V17_STORE_FOOD_IMAGE(
  P_BASE64 IN CLOB,
  P_CONTENT_TYPE IN VARCHAR2,
  P_IMAGE_URL OUT VARCHAR2
) IS
  L_IMAGE_KEY VARCHAR2(80);
  L_IMAGE_LENGTH PLS_INTEGER;
  L_IMAGE_OFFSET PLS_INTEGER := 1;
  L_IMAGE_CHUNK VARCHAR2(32764);
  L_IMAGE_RAW RAW(32767);
  L_IMAGE_DATA BLOB;
BEGIN
  IF LOWER(TRIM(P_CONTENT_TYPE)) <> 'image/jpeg'
     OR P_BASE64 IS NULL
     OR DBMS_LOB.GETLENGTH(P_BASE64) < 4
     OR DBMS_LOB.GETLENGTH(P_BASE64) > 1300000
     OR MOD(DBMS_LOB.GETLENGTH(P_BASE64), 4) <> 0 THEN
    RAISE_APPLICATION_ERROR(-20753, 'Upload a valid JPEG photo smaller than 900 KB.');
  END IF;

  L_IMAGE_KEY := 'food-upload-' || LOWER(RAWTOHEX(SYS_GUID()));
  INSERT INTO ZWE_DEMO_MEDIA(IMAGE_KEY, CONTENT_TYPE, IMAGE_DATA)
  VALUES(L_IMAGE_KEY, 'image/jpeg', EMPTY_BLOB())
  RETURNING IMAGE_DATA INTO L_IMAGE_DATA;

  L_IMAGE_LENGTH := DBMS_LOB.GETLENGTH(P_BASE64);
  WHILE L_IMAGE_OFFSET <= L_IMAGE_LENGTH LOOP
    L_IMAGE_CHUNK := DBMS_LOB.SUBSTR(P_BASE64, 32764, L_IMAGE_OFFSET);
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
  P_IMAGE_URL := '/api/oracle-media/' || L_IMAGE_KEY;
END;
/

BEGIN
  ORDS.DEFINE_TEMPLATE(
    p_module_name => 'zwe',
    p_pattern => 'food/',
    p_comments => 'Public open food feed including provider business type'
  );
  ORDS.DEFINE_HANDLER(
    p_module_name => 'zwe',
    p_pattern => 'food/',
    p_method => 'GET',
    p_source_type => ORDS.source_type_collection_feed,
    p_source => q'~
      SELECT F.FOOD_ID,F.FOOD_NAME,F.FOOD_CATEGORY,F.DESCRIPTION,F.FOOD_IMAGE_URL,
             F.PROVIDER_ID,P.BUSINESS_NAME PROVIDER_NAME,
             P.BUSINESS_TYPE PROVIDER_BUSINESS_TYPE,
             F.TOTAL_QUANTITY_KG,F.REMAINING_QUANTITY_KG,F.LISTING_TYPE,
             F.PRICE_PER_KG,F.CURRENCY_CODE,F.ALLERGENS,F.FOOD_SAFETY_NOTES,
             F.BEST_BEFORE_DATE,F.COLLECTION_ADDRESS,F.LATITUDE,F.LONGITUDE,
             F.COLLECTION_DEADLINE,F.LISTING_STATUS,F.CREATED_AT
        FROM ZWE_MARKETPLACE_V F
        JOIN ZWE_PROVIDERS P ON P.PROVIDER_ID=F.PROVIDER_ID
       ORDER BY F.CREATED_AT DESC
    ~'
  );

  ORDS.DEFINE_TEMPLATE(
    p_module_name => 'zwe',
    p_pattern => 'food/:id',
    p_comments => 'Public food detail including provider business type'
  );
  ORDS.DEFINE_HANDLER(
    p_module_name => 'zwe',
    p_pattern => 'food/:id',
    p_method => 'GET',
    p_source_type => ORDS.source_type_collection_item,
    p_source => q'~
      SELECT F.FOOD_ID,F.FOOD_NAME,F.FOOD_CATEGORY,F.DESCRIPTION,F.FOOD_IMAGE_URL,
             F.PROVIDER_ID,P.BUSINESS_NAME PROVIDER_NAME,
             P.BUSINESS_TYPE PROVIDER_BUSINESS_TYPE,
             F.TOTAL_QUANTITY_KG,F.REMAINING_QUANTITY_KG,F.LISTING_TYPE,
             F.PRICE_PER_KG,F.CURRENCY_CODE,F.ALLERGENS,F.FOOD_SAFETY_NOTES,
             F.BEST_BEFORE_DATE,F.COLLECTION_ADDRESS,F.LATITUDE,F.LONGITUDE,
             F.COLLECTION_DEADLINE,F.LISTING_STATUS,F.CREATED_AT
        FROM ZWE_MARKETPLACE_V F
        JOIN ZWE_PROVIDERS P ON P.PROVIDER_ID=F.PROVIDER_ID
       WHERE F.FOOD_ID=:id
    ~'
  );

  ORDS.DEFINE_TEMPLATE(
    p_module_name => 'zwe',
    p_pattern => 'provider/me/listings',
    p_comments => 'Create provider-owned listings'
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

  PROCEDURE SEND_JSON(P_BODY VARCHAR2) IS
  BEGIN
    OWA_UTIL.MIME_HEADER('application/json',FALSE);
    OWA_UTIL.HTTP_HEADER_CLOSE;
    HTP.P(P_BODY);
  END;
BEGIN
  J := JSON_OBJECT_T.PARSE(:body_text);
  IF NOT J.HAS('token') THEN
    RAISE_APPLICATION_ERROR(-20990, 'Missing authentication token.');
  END IF;
  ZWE_RESOLVE_AUTH_ACCOUNT(
    ZWE_ORDS_AUTH_SUBJECT_FROM_TOKEN(J.GET_STRING('token')),
    L_ROLE,L_PROVIDER_ID,L_RECEIVER_ID
  );
  IF L_ROLE <> 'PROVIDER' OR L_PROVIDER_ID IS NULL THEN
    RAISE_APPLICATION_ERROR(-20804, 'Provider account required.');
  END IF;

  L_IMAGE_URL := TRIM(J.GET_STRING('food_image_url'));
  IF J.HAS('food_image_base64') THEN
    L_IMAGE_BASE64 := J.GET_CLOB('food_image_base64');
    L_IMAGE_TYPE := J.GET_STRING('food_image_content_type');
    ZWE_V17_STORE_FOOD_IMAGE(L_IMAGE_BASE64,L_IMAGE_TYPE,L_IMAGE_URL);
  ELSIF J.HAS('food_image_content_type') THEN
    RAISE_APPLICATION_ERROR(-20753, 'A photo content type requires an uploaded photo.');
  ELSIF L_IMAGE_URL IS NOT NULL
    AND NOT REGEXP_LIKE(L_IMAGE_URL, '^/api/oracle-media/[A-Za-z0-9-]+$') THEN
    RAISE_APPLICATION_ERROR(-20753, 'Food photos must be stored in Oracle.');
  END IF;

  ZWE_CREATE_LISTING(
    L_PROVIDER_ID,
    J.GET_STRING('food_name'),
    J.GET_STRING('food_category'),
    J.GET_CLOB('description'),
    L_IMAGE_URL,
    J.GET_NUMBER('quantity_kg'),
    J.GET_STRING('listing_type'),
    NVL(J.GET_NUMBER('price_per_kg'),0),
    J.GET_STRING('allergens'),
    J.GET_STRING('food_safety_notes'),
    CASE WHEN J.GET_STRING('best_before_date') IS NOT NULL
         THEN TO_DATE(J.GET_STRING('best_before_date'),'YYYY-MM-DD') END,
    J.GET_STRING('collection_address'),
    J.GET_NUMBER('latitude'),
    J.GET_NUMBER('longitude'),
    TO_TIMESTAMP(
      REPLACE(SUBSTR(J.GET_STRING('collection_deadline'),1,19),' ','T'),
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
    ELSIF SQLCODE BETWEEN -20993 AND -20990 THEN
      :status_code := 401;
      SEND_JSON('{"success":false,"message":"Your sign-in session is invalid or expired. Sign in again."}');
    ELSIF SQLCODE = -20804 THEN
      :status_code := 403;
      SEND_JSON('{"success":false,"message":"A verified provider account is required."}');
    ELSE
      RAISE;
    END IF;
END;
~'
  );

  ORDS.DEFINE_TEMPLATE(
    p_module_name => 'zwe',
    p_pattern => 'provider/me/listings/:id',
    p_comments => 'Update a provider-owned active listing using body-token authentication'
  );
  ORDS.DEFINE_HANDLER(
    p_module_name => 'zwe',
    p_pattern => 'provider/me/listings/:id',
    p_method => 'PUT',
    p_source_type => ORDS.source_type_plsql,
    p_mimes_allowed => 'application/json',
    p_source => q'~
DECLARE
  J JSON_OBJECT_T;
  L_ROLE VARCHAR2(20);
  L_PROVIDER_ID NUMBER;
  L_RECEIVER_ID NUMBER;
  L_STATUS VARCHAR2(20);
  L_DEADLINE TIMESTAMP;
  L_VERIFICATION_STATUS VARCHAR2(20);
  L_ACCOUNT_STATUS VARCHAR2(20);
  L_NAME VARCHAR2(200);
  L_CATEGORY VARCHAR2(40);
  L_TYPE VARCHAR2(15);
  L_PRICE NUMBER(10,2);
  L_ADDRESS VARCHAR2(500);
  L_LAT NUMBER(9,6);
  L_LON NUMBER(9,6);
  L_IMAGE_URL VARCHAR2(1000);
  L_IMAGE_BASE64 CLOB;
  L_IMAGE_TYPE VARCHAR2(100);
  L_IMAGE_SUPPLIED NUMBER := 0;
  L_ERROR_CODE NUMBER;

  PROCEDURE SEND_JSON(P_BODY VARCHAR2) IS
  BEGIN
    OWA_UTIL.MIME_HEADER('application/json',FALSE);
    OWA_UTIL.HTTP_HEADER_CLOSE;
    HTP.P(P_BODY);
  END;
BEGIN
  J := JSON_OBJECT_T.PARSE(:body_text);
  IF NOT J.HAS('token') THEN
    RAISE_APPLICATION_ERROR(-20990, 'Missing authentication token.');
  END IF;
  ZWE_RESOLVE_AUTH_ACCOUNT(
    ZWE_ORDS_AUTH_SUBJECT_FROM_TOKEN(J.GET_STRING('token')),
    L_ROLE,L_PROVIDER_ID,L_RECEIVER_ID
  );
  IF L_ROLE <> 'PROVIDER' OR L_PROVIDER_ID IS NULL THEN
    RAISE_APPLICATION_ERROR(-20804, 'Provider account required.');
  END IF;
  SELECT VERIFICATION_STATUS,ACCOUNT_STATUS
    INTO L_VERIFICATION_STATUS,L_ACCOUNT_STATUS
    FROM ZWE_PROVIDERS
   WHERE PROVIDER_ID=L_PROVIDER_ID;
  IF L_VERIFICATION_STATUS<>'VERIFIED' OR L_ACCOUNT_STATUS<>'ACTIVE' THEN
    RAISE_APPLICATION_ERROR(-20804, 'Provider account must be verified and active.');
  END IF;

  L_NAME := TRIM(J.GET_STRING('food_name'));
  L_CATEGORY := UPPER(TRIM(J.GET_STRING('food_category')));
  L_TYPE := UPPER(TRIM(J.GET_STRING('listing_type')));
  L_PRICE := NVL(J.GET_NUMBER('price_per_kg'),0);
  L_ADDRESS := TRIM(J.GET_STRING('collection_address'));
  L_LAT := J.GET_NUMBER('latitude');
  L_LON := J.GET_NUMBER('longitude');

  IF L_NAME IS NULL OR L_ADDRESS IS NULL THEN
    RAISE_APPLICATION_ERROR(-20751, 'Food name and collection address are required.');
  END IF;
  IF L_CATEGORY NOT IN ('COOKED_MEALS','BAKERY','FRUITS_VEGETABLES',
                        'PACKAGED_FOOD','DAIRY','OTHER') THEN
    RAISE_APPLICATION_ERROR(-20751, 'Choose a valid food category.');
  END IF;
  IF L_TYPE NOT IN ('FREE','DISCOUNTED')
     OR (L_TYPE='DISCOUNTED' AND L_PRICE<=0) THEN
    RAISE_APPLICATION_ERROR(-20751, 'Choose a valid listing type and price.');
  END IF;
  IF (L_LAT IS NULL AND L_LON IS NOT NULL)
     OR (L_LAT IS NOT NULL AND L_LON IS NULL)
     OR (L_LAT IS NOT NULL AND (L_LAT < -90 OR L_LAT > 90))
     OR (L_LON IS NOT NULL AND (L_LON < -180 OR L_LON > 180)) THEN
    RAISE_APPLICATION_ERROR(-20751, 'Choose a valid map location or leave it unset.');
  END IF;

  BEGIN
    SELECT LISTING_STATUS,COLLECTION_DEADLINE
      INTO L_STATUS,L_DEADLINE
      FROM ZWE_FOOD_ITEMS
     WHERE FOOD_ID=:id AND PROVIDER_ID=L_PROVIDER_ID
     FOR UPDATE;
  EXCEPTION
    WHEN NO_DATA_FOUND THEN
      RAISE_APPLICATION_ERROR(-20105, 'Listing not found or not owned by this provider.');
  END;
  IF L_STATUS NOT IN ('AVAILABLE','PARTIALLY_CLAIMED') THEN
    RAISE_APPLICATION_ERROR(-20105, 'Only an active listing can be edited.');
  END IF;
  IF L_DEADLINE<=ZWE_NOW THEN
    RAISE_APPLICATION_ERROR(-20105, 'Expired listings cannot be edited.');
  END IF;

  IF J.HAS('food_image_base64') THEN
    L_IMAGE_BASE64 := J.GET_CLOB('food_image_base64');
    L_IMAGE_TYPE := J.GET_STRING('food_image_content_type');
    ZWE_V17_STORE_FOOD_IMAGE(L_IMAGE_BASE64,L_IMAGE_TYPE,L_IMAGE_URL);
    L_IMAGE_SUPPLIED := 1;
  ELSIF J.HAS('food_image_url') THEN
    L_IMAGE_URL := J.GET_STRING('food_image_url');
    IF L_IMAGE_URL IS NOT NULL
       AND NOT REGEXP_LIKE(L_IMAGE_URL,'^/api/oracle-media/[A-Za-z0-9-]+$') THEN
      RAISE_APPLICATION_ERROR(-20753, 'Food photos must be stored in Oracle.');
    END IF;
    L_IMAGE_SUPPLIED := 1;
  END IF;

  UPDATE ZWE_FOOD_ITEMS
     SET FOOD_NAME=L_NAME,
         FOOD_CATEGORY=L_CATEGORY,
         DESCRIPTION=J.GET_CLOB('description'),
     FOOD_SAFETY_NOTES=NULL,
         LISTING_TYPE=L_TYPE,
         PRICE_PER_KG=CASE WHEN L_TYPE='FREE' THEN 0 ELSE L_PRICE END,
         ALLERGENS=J.GET_STRING('allergens'),
         COLLECTION_ADDRESS=L_ADDRESS,
         LATITUDE=L_LAT,
         LONGITUDE=L_LON,
         FOOD_IMAGE_URL=CASE WHEN L_IMAGE_SUPPLIED=1 THEN L_IMAGE_URL ELSE FOOD_IMAGE_URL END,
         UPDATED_AT=SYSTIMESTAMP
   WHERE FOOD_ID=:id AND PROVIDER_ID=L_PROVIDER_ID;
  COMMIT;
  :status_code := 200;
  SEND_JSON('{"success":true}');
EXCEPTION
  WHEN OTHERS THEN
    L_ERROR_CODE := SQLCODE;
    ROLLBACK;
    IF L_ERROR_CODE BETWEEN -20993 AND -20990 THEN
      :status_code := 401;
      SEND_JSON('{"success":false,"message":"Your sign-in session is invalid or expired. Sign in again."}');
    ELSIF L_ERROR_CODE = -20804 THEN
      :status_code := 403;
      SEND_JSON('{"success":false,"message":"A verified provider account is required."}');
    ELSIF L_ERROR_CODE IN (-20105,-20751) THEN
      :status_code := 400;
      SEND_JSON('{"success":false,"message":"This listing could not be updated. Check its fields and current status."}');
    ELSIF L_ERROR_CODE = -20753 THEN
      :status_code := 400;
      SEND_JSON('{"success":false,"message":"Upload a valid JPEG photo smaller than 900 KB."}');
    ELSE
      RAISE;
    END IF;
END;
~'
  );

  ORDS.DEFINE_TEMPLATE(
    p_module_name => 'zwe',
    p_pattern => 'provider/me/listings/:id/cancel',
    p_comments => 'Cancel a provider-owned active listing using body-token authentication'
  );
  ORDS.DEFINE_HANDLER(
    p_module_name => 'zwe',
    p_pattern => 'provider/me/listings/:id/cancel',
    p_method => 'POST',
    p_source_type => ORDS.source_type_plsql,
    p_mimes_allowed => 'application/json',
    p_source => q'~
DECLARE
  J JSON_OBJECT_T;
  L_ROLE VARCHAR2(20);
  L_PROVIDER_ID NUMBER;
  L_RECEIVER_ID NUMBER;
  L_VERIFICATION_STATUS VARCHAR2(20);
  L_ACCOUNT_STATUS VARCHAR2(20);

  PROCEDURE SEND_JSON(P_BODY VARCHAR2) IS
  BEGIN
    OWA_UTIL.MIME_HEADER('application/json',FALSE);
    OWA_UTIL.HTTP_HEADER_CLOSE;
    HTP.P(P_BODY);
  END;
BEGIN
  J := JSON_OBJECT_T.PARSE(:body_text);
  IF NOT J.HAS('token') THEN
    RAISE_APPLICATION_ERROR(-20990, 'Missing authentication token.');
  END IF;
  ZWE_RESOLVE_AUTH_ACCOUNT(
    ZWE_ORDS_AUTH_SUBJECT_FROM_TOKEN(J.GET_STRING('token')),
    L_ROLE,L_PROVIDER_ID,L_RECEIVER_ID
  );
  IF L_ROLE <> 'PROVIDER' OR L_PROVIDER_ID IS NULL THEN
    RAISE_APPLICATION_ERROR(-20804, 'Provider account required.');
  END IF;
  SELECT VERIFICATION_STATUS,ACCOUNT_STATUS
    INTO L_VERIFICATION_STATUS,L_ACCOUNT_STATUS
    FROM ZWE_PROVIDERS
   WHERE PROVIDER_ID=L_PROVIDER_ID;
  IF L_VERIFICATION_STATUS<>'VERIFIED' OR L_ACCOUNT_STATUS<>'ACTIVE' THEN
    RAISE_APPLICATION_ERROR(-20804, 'Provider account must be verified and active.');
  END IF;
  ZWE_CANCEL_LISTING(:id,L_PROVIDER_ID);
  COMMIT;
  :status_code := 200;
  SEND_JSON('{"success":true}');
EXCEPTION
  WHEN OTHERS THEN
    ROLLBACK;
    IF SQLCODE BETWEEN -20993 AND -20990 THEN
      :status_code := 401;
      SEND_JSON('{"success":false,"message":"Your sign-in session is invalid or expired. Sign in again."}');
    ELSIF SQLCODE = -20804 THEN
      :status_code := 403;
      SEND_JSON('{"success":false,"message":"A verified provider account is required."}');
    ELSIF SQLCODE IN (-20106, -20105) THEN
      :status_code := 409;
      SEND_JSON('{"success":false,"message":"This listing is not active or is not owned by this provider."}');
    ELSIF SQLCODE = -1403 THEN
      :status_code := 404;
      SEND_JSON('{"success":false,"message":"Provider or listing was not found."}');
    ELSE
      RAISE;
    END IF;
END;
~'
  );

  ORDS.DEFINE_TEMPLATE(
    p_module_name => 'zwe',
    p_pattern => 'provider/me/dashboard',
    p_comments => 'Provider-owned listings and claims using body-token authentication'
  );
  ORDS.DEFINE_HANDLER(
    p_module_name => 'zwe',
    p_pattern => 'provider/me/dashboard',
    p_method => 'POST',
    p_source_type => ORDS.source_type_plsql,
    p_mimes_allowed => 'application/json',
    p_source => q'~
DECLARE
  J JSON_OBJECT_T;
  L_ROLE VARCHAR2(20);
  L_PROVIDER_ID NUMBER;
  L_RECEIVER_ID NUMBER;
  L_BODY CLOB;
  L_ERROR_CODE NUMBER;

  PROCEDURE SEND_BODY(P_STATUS NUMBER) IS
    L_POSITION PLS_INTEGER := 1;
    L_LENGTH PLS_INTEGER;
  BEGIN
    :status_code := P_STATUS;
    OWA_UTIL.MIME_HEADER('application/json', FALSE);
    OWA_UTIL.HTTP_HEADER_CLOSE;
    L_LENGTH := DBMS_LOB.GETLENGTH(L_BODY);
    WHILE L_POSITION <= L_LENGTH LOOP
      HTP.PRN(DBMS_LOB.SUBSTR(L_BODY,32767,L_POSITION));
      L_POSITION := L_POSITION + 32767;
    END LOOP;
    APEX_JSON.FREE_OUTPUT;
  END;

  PROCEDURE SEND_ERROR(P_STATUS NUMBER,P_MESSAGE VARCHAR2) IS
  BEGIN
    APEX_JSON.INITIALIZE_CLOB_OUTPUT;
    APEX_JSON.OPEN_OBJECT;
    APEX_JSON.WRITE('success',FALSE);
    APEX_JSON.WRITE('message',P_MESSAGE);
    APEX_JSON.CLOSE_OBJECT;
    L_BODY := APEX_JSON.GET_CLOB_OUTPUT;
    SEND_BODY(P_STATUS);
  END;
BEGIN
  J := JSON_OBJECT_T.PARSE(:body_text);
  IF NOT J.HAS('token') THEN
    RAISE_APPLICATION_ERROR(-20990,'Missing authentication token.');
  END IF;
  ZWE_RESOLVE_AUTH_ACCOUNT(
    ZWE_ORDS_AUTH_SUBJECT_FROM_TOKEN(J.GET_STRING('token')),
    L_ROLE,L_PROVIDER_ID,L_RECEIVER_ID
  );
  IF L_ROLE <> 'PROVIDER' OR L_PROVIDER_ID IS NULL THEN
    RAISE_APPLICATION_ERROR(-20804,'Provider account required.');
  END IF;

  APEX_JSON.INITIALIZE_CLOB_OUTPUT;
  APEX_JSON.OPEN_OBJECT;
  APEX_JSON.OPEN_ARRAY('listings');
  FOR R IN (
    SELECT F.FOOD_ID,F.FOOD_NAME,F.FOOD_CATEGORY,F.DESCRIPTION,
           F.FOOD_IMAGE_URL,F.PROVIDER_ID,P.BUSINESS_NAME PROVIDER_NAME,
           P.BUSINESS_TYPE PROVIDER_BUSINESS_TYPE,F.TOTAL_QUANTITY_KG,
           F.REMAINING_QUANTITY_KG,F.LISTING_TYPE,F.PRICE_PER_KG,
           F.CURRENCY_CODE,F.ALLERGENS,F.FOOD_SAFETY_NOTES,F.BEST_BEFORE_DATE,
           F.COLLECTION_ADDRESS,F.LATITUDE,F.LONGITUDE,F.COLLECTION_DEADLINE,
           F.LISTING_STATUS,F.CREATED_AT
      FROM ZWE_FOOD_ITEMS F
      JOIN ZWE_PROVIDERS P ON P.PROVIDER_ID=F.PROVIDER_ID
     WHERE F.PROVIDER_ID=L_PROVIDER_ID
     ORDER BY F.CREATED_AT DESC,F.FOOD_ID DESC
  ) LOOP
    APEX_JSON.OPEN_OBJECT;
    APEX_JSON.WRITE('food_id',R.FOOD_ID);
    APEX_JSON.WRITE('food_name',R.FOOD_NAME);
    APEX_JSON.WRITE('food_category',R.FOOD_CATEGORY);
    APEX_JSON.WRITE('description',R.DESCRIPTION,TRUE);
    APEX_JSON.WRITE('food_image_url',R.FOOD_IMAGE_URL,TRUE);
    APEX_JSON.WRITE('provider_id',R.PROVIDER_ID);
    APEX_JSON.WRITE('provider_name',R.PROVIDER_NAME);
    APEX_JSON.WRITE('provider_business_type',R.PROVIDER_BUSINESS_TYPE);
    APEX_JSON.WRITE('total_quantity_kg',R.TOTAL_QUANTITY_KG);
    APEX_JSON.WRITE('remaining_quantity_kg',R.REMAINING_QUANTITY_KG);
    APEX_JSON.WRITE('listing_type',R.LISTING_TYPE);
    APEX_JSON.WRITE('price_per_kg',R.PRICE_PER_KG);
    APEX_JSON.WRITE('currency_code',R.CURRENCY_CODE);
    APEX_JSON.WRITE('allergens',R.ALLERGENS,TRUE);
    APEX_JSON.WRITE('food_safety_notes',R.FOOD_SAFETY_NOTES,TRUE);
    APEX_JSON.WRITE('best_before_date',R.BEST_BEFORE_DATE,TRUE);
    APEX_JSON.WRITE('collection_address',R.COLLECTION_ADDRESS);
    APEX_JSON.WRITE('latitude',R.LATITUDE,TRUE);
    APEX_JSON.WRITE('longitude',R.LONGITUDE,TRUE);
    APEX_JSON.WRITE('collection_deadline',R.COLLECTION_DEADLINE);
    APEX_JSON.WRITE('listing_status',R.LISTING_STATUS);
    APEX_JSON.WRITE('created_at',R.CREATED_AT);
    APEX_JSON.CLOSE_OBJECT;
  END LOOP;
  APEX_JSON.CLOSE_ARRAY;

  APEX_JSON.OPEN_ARRAY('claims');
  FOR R IN (
    SELECT C.CLAIM_ID,C.FOOD_ID,C.RECEIVER_ID,R.DISPLAY_NAME RECEIVER_NAME,
           F.FOOD_NAME,F.FOOD_IMAGE_URL,P.BUSINESS_NAME PROVIDER_NAME,
           F.COLLECTION_ADDRESS,C.QUANTITY_CLAIMED_KG,C.UNIT_PRICE,
           C.TOTAL_PRICE,C.CURRENCY_CODE,C.CLAIM_STATUS,C.CLAIMED_AT,
           C.COLLECTION_DEADLINE,C.COLLECTED_AT,
           CASE WHEN C.CLAIM_STATUS='RESERVED' THEN C.PICKUP_CODE END PICKUP_CODE,
           PY.PAYMENT_STATUS
      FROM ZWE_CLAIMS C
      JOIN ZWE_FOOD_ITEMS F ON F.FOOD_ID=C.FOOD_ID
      JOIN ZWE_PROVIDERS P ON P.PROVIDER_ID=F.PROVIDER_ID
      JOIN ZWE_RECEIVERS R ON R.RECEIVER_ID=C.RECEIVER_ID
      LEFT JOIN ZWE_PAYMENTS PY ON PY.CLAIM_ID=C.CLAIM_ID
     WHERE F.PROVIDER_ID=L_PROVIDER_ID
     ORDER BY C.CLAIMED_AT DESC,C.CLAIM_ID DESC
  ) LOOP
    APEX_JSON.OPEN_OBJECT;
    APEX_JSON.WRITE('claim_id',R.CLAIM_ID);
    APEX_JSON.WRITE('food_id',R.FOOD_ID);
    APEX_JSON.WRITE('receiver_id',R.RECEIVER_ID);
    APEX_JSON.WRITE('receiver_name',R.RECEIVER_NAME);
    APEX_JSON.WRITE('food_name',R.FOOD_NAME,TRUE);
    APEX_JSON.WRITE('food_image_url',R.FOOD_IMAGE_URL,TRUE);
    APEX_JSON.WRITE('provider_name',R.PROVIDER_NAME,TRUE);
    APEX_JSON.WRITE('collection_address',R.COLLECTION_ADDRESS,TRUE);
    APEX_JSON.WRITE('quantity_claimed_kg',R.QUANTITY_CLAIMED_KG);
    APEX_JSON.WRITE('unit_price',R.UNIT_PRICE,TRUE);
    APEX_JSON.WRITE('total_price',R.TOTAL_PRICE,TRUE);
    APEX_JSON.WRITE('currency_code',R.CURRENCY_CODE,TRUE);
    APEX_JSON.WRITE('claim_status',R.CLAIM_STATUS);
    APEX_JSON.WRITE('claimed_at',R.CLAIMED_AT);
    APEX_JSON.WRITE('collection_deadline',R.COLLECTION_DEADLINE,TRUE);
    APEX_JSON.WRITE('collected_at',R.COLLECTED_AT,TRUE);
    APEX_JSON.WRITE('pickup_code',R.PICKUP_CODE,TRUE);
    APEX_JSON.WRITE('payment_status',R.PAYMENT_STATUS,TRUE);
    APEX_JSON.CLOSE_OBJECT;
  END LOOP;
  APEX_JSON.CLOSE_ARRAY;
  APEX_JSON.CLOSE_OBJECT;
  L_BODY := APEX_JSON.GET_CLOB_OUTPUT;
  SEND_BODY(200);
EXCEPTION
  WHEN OTHERS THEN
    L_ERROR_CODE := SQLCODE;
    ROLLBACK;
    IF L_ERROR_CODE BETWEEN -20993 AND -20990 THEN
      SEND_ERROR(401,'Your sign-in session is invalid or expired. Sign in again.');
    ELSIF L_ERROR_CODE = -20804 THEN
      SEND_ERROR(403,'A verified provider account is required.');
    ELSE
      SEND_ERROR(500,'Oracle could not load your provider dashboard.');
    END IF;
END;
~'
  );

  ORDS.DEFINE_TEMPLATE(
    p_module_name => 'zwe',
    p_pattern => 'pickup/confirm',
    p_comments => 'Confirm provider pickups using body-token authentication'
  );
  ORDS.DEFINE_HANDLER(
    p_module_name => 'zwe',
    p_pattern => 'pickup/confirm',
    p_method => 'POST',
    p_source_type => ORDS.source_type_plsql,
    p_mimes_allowed => 'application/json',
    p_source => q'~
DECLARE
  J JSON_OBJECT_T;
  L_ROLE VARCHAR2(20);
  L_PROVIDER_ID NUMBER;
  L_RECEIVER_ID NUMBER;
  L_PICKUP_CODE VARCHAR2(64);
  L_ERROR_CODE NUMBER;
  L_BODY CLOB;

  PROCEDURE SEND_BODY(P_STATUS NUMBER) IS
    L_POSITION PLS_INTEGER := 1;
    L_LENGTH PLS_INTEGER;
  BEGIN
    :status_code := P_STATUS;
    OWA_UTIL.MIME_HEADER('application/json',FALSE);
    OWA_UTIL.HTTP_HEADER_CLOSE;
    L_LENGTH := DBMS_LOB.GETLENGTH(L_BODY);
    WHILE L_POSITION <= L_LENGTH LOOP
      HTP.PRN(DBMS_LOB.SUBSTR(L_BODY,32767,L_POSITION));
      L_POSITION := L_POSITION + 32767;
    END LOOP;
    APEX_JSON.FREE_OUTPUT;
  END;

  PROCEDURE SEND_ERROR(P_STATUS NUMBER,P_MESSAGE VARCHAR2) IS
  BEGIN
    APEX_JSON.INITIALIZE_CLOB_OUTPUT;
    APEX_JSON.OPEN_OBJECT;
    APEX_JSON.WRITE('success',FALSE);
    APEX_JSON.WRITE('message',P_MESSAGE);
    APEX_JSON.CLOSE_OBJECT;
    L_BODY := APEX_JSON.GET_CLOB_OUTPUT;
    SEND_BODY(P_STATUS);
  END;
BEGIN
  J := JSON_OBJECT_T.PARSE(:body_text);
  IF NOT J.HAS('token') THEN
    RAISE_APPLICATION_ERROR(-20990,'Missing authentication token.');
  END IF;
  L_PICKUP_CODE := UPPER(TRIM(J.GET_STRING('pickup_code')));
  IF L_PICKUP_CODE IS NULL OR LENGTH(L_PICKUP_CODE)>64 THEN
    SEND_ERROR(400,'Enter a valid pickup code.');
    RETURN;
  END IF;

  ZWE_RESOLVE_AUTH_ACCOUNT(
    ZWE_ORDS_AUTH_SUBJECT_FROM_TOKEN(J.GET_STRING('token')),
    L_ROLE,L_PROVIDER_ID,L_RECEIVER_ID
  );
  IF L_ROLE <> 'PROVIDER' OR L_PROVIDER_ID IS NULL THEN
    RAISE_APPLICATION_ERROR(-20806,'Provider account required.');
  END IF;
  ZWE_CONFIRM_PICKUP(L_PICKUP_CODE,L_PROVIDER_ID);
  COMMIT;
  APEX_JSON.INITIALIZE_CLOB_OUTPUT;
  APEX_JSON.OPEN_OBJECT;
  APEX_JSON.WRITE('success',TRUE);
  APEX_JSON.WRITE('claim_status','COLLECTED');
  APEX_JSON.CLOSE_OBJECT;
  L_BODY := APEX_JSON.GET_CLOB_OUTPUT;
  SEND_BODY(200);
EXCEPTION
  WHEN OTHERS THEN
    L_ERROR_CODE := SQLCODE;
    ROLLBACK;
    IF L_ERROR_CODE BETWEEN -20993 AND -20990 THEN
      SEND_ERROR(401,'Your sign-in session is invalid or expired. Sign in again.');
    ELSIF L_ERROR_CODE IN (-20806,-20301) THEN
      SEND_ERROR(403,'A verified, active provider account is required.');
    ELSIF L_ERROR_CODE IN (-20302,-20303,-20304) THEN
      SEND_ERROR(409,'Pickup code not found, already used, expired, or not for your listings.');
    ELSE
      SEND_ERROR(500,'Oracle could not confirm this pickup.');
    END IF;
END;
~'
  );

  ORDS.DEFINE_TEMPLATE(
    p_module_name => 'zwe',
    p_pattern => 'receiver/me/claims',
    p_comments => 'Receiver claim history using body-token authentication'
  );
  ORDS.DEFINE_HANDLER(
    p_module_name => 'zwe',
    p_pattern => 'receiver/me/claims',
    p_method => 'POST',
    p_source_type => ORDS.source_type_plsql,
    p_mimes_allowed => 'application/json',
    p_source => q'~
DECLARE
  J JSON_OBJECT_T;
  L_ROLE VARCHAR2(20);
  L_PROVIDER_ID NUMBER;
  L_RECEIVER_ID NUMBER;
  L_BODY CLOB;
  L_ERROR_CODE NUMBER;
  L_COUNT PLS_INTEGER := 0;

  PROCEDURE SEND_BODY(P_STATUS NUMBER) IS
    L_POSITION PLS_INTEGER := 1;
    L_LENGTH PLS_INTEGER;
  BEGIN
    :status_code := P_STATUS;
    OWA_UTIL.MIME_HEADER('application/json',FALSE);
    OWA_UTIL.HTTP_HEADER_CLOSE;
    L_LENGTH := DBMS_LOB.GETLENGTH(L_BODY);
    WHILE L_POSITION <= L_LENGTH LOOP
      HTP.PRN(DBMS_LOB.SUBSTR(L_BODY,32767,L_POSITION));
      L_POSITION := L_POSITION + 32767;
    END LOOP;
    APEX_JSON.FREE_OUTPUT;
  END;

  PROCEDURE SEND_ERROR(P_STATUS NUMBER,P_MESSAGE VARCHAR2) IS
  BEGIN
    APEX_JSON.INITIALIZE_CLOB_OUTPUT;
    APEX_JSON.OPEN_OBJECT;
    APEX_JSON.WRITE('success',FALSE);
    APEX_JSON.WRITE('message',P_MESSAGE);
    APEX_JSON.CLOSE_OBJECT;
    L_BODY := APEX_JSON.GET_CLOB_OUTPUT;
    SEND_BODY(P_STATUS);
  END;
BEGIN
  J := JSON_OBJECT_T.PARSE(:body_text);
  IF NOT J.HAS('token') THEN
    RAISE_APPLICATION_ERROR(-20990,'Missing authentication token.');
  END IF;
  ZWE_RESOLVE_AUTH_ACCOUNT(
    ZWE_ORDS_AUTH_SUBJECT_FROM_TOKEN(J.GET_STRING('token')),
    L_ROLE,L_PROVIDER_ID,L_RECEIVER_ID
  );
  IF L_ROLE <> 'RECEIVER' OR L_RECEIVER_ID IS NULL THEN
    RAISE_APPLICATION_ERROR(-20803,'Receiver account required.');
  END IF;

  APEX_JSON.INITIALIZE_CLOB_OUTPUT;
  APEX_JSON.OPEN_OBJECT;
  APEX_JSON.OPEN_ARRAY('items');
  FOR R IN (
    SELECT C.CLAIM_ID,C.FOOD_ID,F.FOOD_NAME,F.FOOD_IMAGE_URL,
           P.BUSINESS_NAME PROVIDER_NAME,F.COLLECTION_ADDRESS,
           C.QUANTITY_CLAIMED_KG,C.UNIT_PRICE,C.TOTAL_PRICE,C.CURRENCY_CODE,
           C.CLAIM_STATUS,C.CLAIMED_AT,C.COLLECTION_DEADLINE,C.COLLECTED_AT,
           CASE WHEN C.CLAIM_STATUS='RESERVED' THEN C.PICKUP_CODE END PICKUP_CODE,
           PY.PAYMENT_STATUS
      FROM ZWE_CLAIMS C
      JOIN ZWE_FOOD_ITEMS F ON F.FOOD_ID=C.FOOD_ID
      JOIN ZWE_PROVIDERS P ON P.PROVIDER_ID=F.PROVIDER_ID
      LEFT JOIN ZWE_PAYMENTS PY ON PY.CLAIM_ID=C.CLAIM_ID
     WHERE C.RECEIVER_ID=L_RECEIVER_ID
     ORDER BY C.CLAIMED_AT DESC
  ) LOOP
    L_COUNT := L_COUNT + 1;
    APEX_JSON.OPEN_OBJECT;
    APEX_JSON.WRITE('claim_id',R.CLAIM_ID);
    APEX_JSON.WRITE('food_id',R.FOOD_ID);
    APEX_JSON.WRITE('food_name',R.FOOD_NAME,TRUE);
    APEX_JSON.WRITE('food_image_url',R.FOOD_IMAGE_URL,TRUE);
    APEX_JSON.WRITE('provider_name',R.PROVIDER_NAME,TRUE);
    APEX_JSON.WRITE('collection_address',R.COLLECTION_ADDRESS,TRUE);
    APEX_JSON.WRITE('quantity_claimed_kg',R.QUANTITY_CLAIMED_KG);
    APEX_JSON.WRITE('unit_price',R.UNIT_PRICE,TRUE);
    APEX_JSON.WRITE('total_price',R.TOTAL_PRICE,TRUE);
    APEX_JSON.WRITE('currency_code',R.CURRENCY_CODE,TRUE);
    APEX_JSON.WRITE('claim_status',R.CLAIM_STATUS);
    APEX_JSON.WRITE('claimed_at',R.CLAIMED_AT);
    APEX_JSON.WRITE('collection_deadline',R.COLLECTION_DEADLINE,TRUE);
    APEX_JSON.WRITE('collected_at',R.COLLECTED_AT,TRUE);
    APEX_JSON.WRITE('pickup_code',R.PICKUP_CODE,TRUE);
    APEX_JSON.WRITE('payment_status',R.PAYMENT_STATUS,TRUE);
    APEX_JSON.CLOSE_OBJECT;
  END LOOP;
  APEX_JSON.CLOSE_ARRAY;
  APEX_JSON.WRITE('hasMore',FALSE);
  APEX_JSON.WRITE('limit',L_COUNT);
  APEX_JSON.WRITE('offset',0);
  APEX_JSON.WRITE('count',L_COUNT);
  APEX_JSON.CLOSE_OBJECT;
  L_BODY := APEX_JSON.GET_CLOB_OUTPUT;
  SEND_BODY(200);
EXCEPTION
  WHEN OTHERS THEN
    L_ERROR_CODE := SQLCODE;
    ROLLBACK;
    IF L_ERROR_CODE BETWEEN -20993 AND -20990 THEN
      SEND_ERROR(401,'Your sign-in token is missing, invalid, or expired. Sign in again.');
    ELSIF L_ERROR_CODE IN (-20001,-20803) THEN
      SEND_ERROR(403,'Sign in with an active receiver account to view claims.');
    ELSE
      SEND_ERROR(500,'Oracle could not load your saved claims.');
    END IF;
END;
~'
  );

  ORDS.DEFINE_TEMPLATE(
    p_module_name => 'zwe',
    p_pattern => 'insights/localities',
    p_comments => 'Observed supply and claim activity by pickup locality'
  );
  ORDS.DEFINE_HANDLER(
    p_module_name => 'zwe',
    p_pattern => 'insights/localities',
    p_method => 'GET',
    p_source_type => ORDS.source_type_collection_feed,
    p_source => q'~
      WITH FOOD_ACTIVITY AS (
        SELECT F.FOOD_ID,F.FOOD_CATEGORY,
               NVL(
                 NULLIF(
                   CASE
                     WHEN LOWER(TRIM(REGEXP_SUBSTR(F.COLLECTION_ADDRESS,'^[^,]+')))
                            IN ('collection point','pickup point','collection location')
                     THEN TRIM(REGEXP_SUBSTR(
                            F.COLLECTION_ADDRESS,
                            '^[^,]+,[[:space:]]*([^,]+)',1,1,NULL,1))
                     ELSE TRIM(REGEXP_SUBSTR(F.COLLECTION_ADDRESS,'^[^,]+'))
                   END,
                   'Collection point'
                 ),
                 'Unknown locality'
               ) PICKUP_LOCALITY,
               F.TOTAL_QUANTITY_KG,
               SUM(CASE WHEN C.CLAIM_STATUS IN ('RESERVED','COLLECTED')
                        THEN C.QUANTITY_CLAIMED_KG ELSE 0 END) OBSERVED_CLAIM_KG
          FROM ZWE_FOOD_ITEMS F
          LEFT JOIN ZWE_CLAIMS C ON C.FOOD_ID=F.FOOD_ID
         WHERE F.CREATED_AT>=ZWE_NOW-NUMTODSINTERVAL(90,'DAY')
           AND F.LISTING_STATUS<>'CANCELLED'
         GROUP BY F.FOOD_ID,F.FOOD_CATEGORY,F.COLLECTION_ADDRESS,F.TOTAL_QUANTITY_KG
      )
      SELECT PICKUP_LOCALITY,FOOD_CATEGORY,COUNT(*) LISTING_COUNT,
             ROUND(SUM(TOTAL_QUANTITY_KG),1) OFFERED_KG,
             ROUND(SUM(OBSERVED_CLAIM_KG),1) OBSERVED_CLAIM_KG,
             ROUND(GREATEST(SUM(TOTAL_QUANTITY_KG)-SUM(OBSERVED_CLAIM_KG),0),1)
               UNCLAIMED_OR_PENDING_KG,
             CASE WHEN SUM(TOTAL_QUANTITY_KG)>0
                  THEN ROUND(SUM(OBSERVED_CLAIM_KG)/SUM(TOTAL_QUANTITY_KG)*100,1)
             END OBSERVED_CLAIM_RATE_PCT
        FROM FOOD_ACTIVITY
       GROUP BY PICKUP_LOCALITY,FOOD_CATEGORY
       ORDER BY OFFERED_KG DESC
    ~'
  );

  COMMIT;
END;
/

-- FAO's global food-wastage totals imply an approximate screening factor of
-- 3.3 Gt CO2e / 1.3 Gt wasted food = 2.54 kg CO2e per kg. It is not a
-- Mauritius- or category-specific lifecycle assessment. Meals are a separate
-- ZWE planning estimate of 400 g per meal (2.5 meals/kg).
UPDATE ZWE_IMPACT_FACTORS
   SET CO2E_KG_PER_KG=2.54,
       MEALS_PER_KG=2.5,
       SOURCE_NAME='FAO global food-wastage average; ZWE meal estimate (400 g/meal)',
       SOURCE_URL='https://www.fao.org/3/i3347e/i3347e.pdf',
       SOURCE_PUBLICATION_YEAR=2013
 WHERE IS_ACTIVE='Y'
   AND (
     LOWER(SOURCE_NAME) LIKE '%demo placeholder%'
     OR LOWER(NVL(SOURCE_URL,' ')) LIKE '%example.org/replace-me%'
   );

COMMIT;
