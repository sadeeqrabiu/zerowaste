-- Zero Waste Exchange V16 provider-hub patch.
-- Adds a body-token provider dashboard feed and makes pickup confirmation use
-- the same body-token authentication supported by this ORDS deployment.
-- Run after the existing V15 patch and the body-token authentication helpers.
-- This patch does not change or delete existing claims, listings, or accounts.

SET DEFINE OFF
WHENEVER SQLERROR EXIT SQL.SQLCODE ROLLBACK

BEGIN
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
      HTP.PRN(DBMS_LOB.SUBSTR(L_BODY, 32767, L_POSITION));
      L_POSITION := L_POSITION + 32767;
    END LOOP;
    APEX_JSON.FREE_OUTPUT;
  END;

  PROCEDURE SEND_ERROR(P_STATUS NUMBER, P_MESSAGE VARCHAR2) IS
  BEGIN
    APEX_JSON.INITIALIZE_CLOB_OUTPUT;
    APEX_JSON.OPEN_OBJECT;
    APEX_JSON.WRITE('success', FALSE);
    APEX_JSON.WRITE('message', P_MESSAGE);
    APEX_JSON.CLOSE_OBJECT;
    L_BODY := APEX_JSON.GET_CLOB_OUTPUT;
    SEND_BODY(P_STATUS);
  END;
BEGIN
  J := JSON_OBJECT_T.PARSE(:body_text);
  IF NOT J.HAS('token') THEN
    RAISE_APPLICATION_ERROR(-20990, 'Missing authentication token.');
  END IF;

  ZWE_RESOLVE_AUTH_ACCOUNT(
    ZWE_ORDS_AUTH_SUBJECT_FROM_TOKEN(J.GET_STRING('token')),
    L_ROLE,
    L_PROVIDER_ID,
    L_RECEIVER_ID
  );
  IF L_ROLE <> 'PROVIDER' OR L_PROVIDER_ID IS NULL THEN
    RAISE_APPLICATION_ERROR(-20804, 'Provider account required.');
  END IF;

  APEX_JSON.INITIALIZE_CLOB_OUTPUT;
  APEX_JSON.OPEN_OBJECT;
  APEX_JSON.OPEN_ARRAY('listings');
  FOR R IN (
    SELECT F.FOOD_ID, F.FOOD_NAME, F.FOOD_CATEGORY, F.DESCRIPTION,
           F.FOOD_IMAGE_URL, F.PROVIDER_ID, P.BUSINESS_NAME PROVIDER_NAME,
           F.TOTAL_QUANTITY_KG, F.REMAINING_QUANTITY_KG, F.LISTING_TYPE,
           F.PRICE_PER_KG, F.CURRENCY_CODE, F.ALLERGENS,
           F.FOOD_SAFETY_NOTES, F.BEST_BEFORE_DATE, F.COLLECTION_ADDRESS,
           F.LATITUDE, F.LONGITUDE, F.COLLECTION_DEADLINE,
           F.LISTING_STATUS, F.CREATED_AT
      FROM ZWE_FOOD_ITEMS F
      JOIN ZWE_PROVIDERS P ON P.PROVIDER_ID = F.PROVIDER_ID
     WHERE F.PROVIDER_ID = L_PROVIDER_ID
     ORDER BY F.CREATED_AT DESC, F.FOOD_ID DESC
  ) LOOP
    APEX_JSON.OPEN_OBJECT;
    APEX_JSON.WRITE('food_id', R.FOOD_ID);
    APEX_JSON.WRITE('food_name', R.FOOD_NAME);
    APEX_JSON.WRITE('food_category', R.FOOD_CATEGORY);
    APEX_JSON.WRITE('description', R.DESCRIPTION, TRUE);
    APEX_JSON.WRITE('food_image_url', R.FOOD_IMAGE_URL, TRUE);
    APEX_JSON.WRITE('provider_id', R.PROVIDER_ID);
    APEX_JSON.WRITE('provider_name', R.PROVIDER_NAME);
    APEX_JSON.WRITE('total_quantity_kg', R.TOTAL_QUANTITY_KG);
    APEX_JSON.WRITE('remaining_quantity_kg', R.REMAINING_QUANTITY_KG);
    APEX_JSON.WRITE('listing_type', R.LISTING_TYPE);
    APEX_JSON.WRITE('price_per_kg', R.PRICE_PER_KG);
    APEX_JSON.WRITE('currency_code', R.CURRENCY_CODE);
    APEX_JSON.WRITE('allergens', R.ALLERGENS, TRUE);
    APEX_JSON.WRITE('food_safety_notes', R.FOOD_SAFETY_NOTES, TRUE);
    APEX_JSON.WRITE('best_before_date', R.BEST_BEFORE_DATE, TRUE);
    APEX_JSON.WRITE('collection_address', R.COLLECTION_ADDRESS);
    APEX_JSON.WRITE('latitude', R.LATITUDE, TRUE);
    APEX_JSON.WRITE('longitude', R.LONGITUDE, TRUE);
    APEX_JSON.WRITE('collection_deadline', R.COLLECTION_DEADLINE);
    APEX_JSON.WRITE('listing_status', R.LISTING_STATUS);
    APEX_JSON.WRITE('created_at', R.CREATED_AT);
    APEX_JSON.CLOSE_OBJECT;
  END LOOP;
  APEX_JSON.CLOSE_ARRAY;

  APEX_JSON.OPEN_ARRAY('claims');
  FOR R IN (
    SELECT C.CLAIM_ID, C.FOOD_ID, C.RECEIVER_ID,
           R.DISPLAY_NAME RECEIVER_NAME, F.FOOD_NAME, F.FOOD_IMAGE_URL,
           P.BUSINESS_NAME PROVIDER_NAME, F.COLLECTION_ADDRESS,
           C.QUANTITY_CLAIMED_KG, C.UNIT_PRICE, C.TOTAL_PRICE,
           C.CURRENCY_CODE, C.CLAIM_STATUS, C.CLAIMED_AT,
           C.COLLECTION_DEADLINE, C.COLLECTED_AT,
           CASE WHEN C.CLAIM_STATUS = 'RESERVED' THEN C.PICKUP_CODE END PICKUP_CODE,
           PY.PAYMENT_STATUS
      FROM ZWE_CLAIMS C
      JOIN ZWE_FOOD_ITEMS F ON F.FOOD_ID = C.FOOD_ID
      JOIN ZWE_PROVIDERS P ON P.PROVIDER_ID = F.PROVIDER_ID
      JOIN ZWE_RECEIVERS R ON R.RECEIVER_ID = C.RECEIVER_ID
      LEFT JOIN ZWE_PAYMENTS PY ON PY.CLAIM_ID = C.CLAIM_ID
     WHERE F.PROVIDER_ID = L_PROVIDER_ID
     ORDER BY C.CLAIMED_AT DESC, C.CLAIM_ID DESC
  ) LOOP
    APEX_JSON.OPEN_OBJECT;
    APEX_JSON.WRITE('claim_id', R.CLAIM_ID);
    APEX_JSON.WRITE('food_id', R.FOOD_ID);
    APEX_JSON.WRITE('receiver_id', R.RECEIVER_ID);
    APEX_JSON.WRITE('receiver_name', R.RECEIVER_NAME);
    APEX_JSON.WRITE('food_name', R.FOOD_NAME);
    APEX_JSON.WRITE('food_image_url', R.FOOD_IMAGE_URL, TRUE);
    APEX_JSON.WRITE('provider_name', R.PROVIDER_NAME);
    APEX_JSON.WRITE('collection_address', R.COLLECTION_ADDRESS);
    APEX_JSON.WRITE('quantity_claimed_kg', R.QUANTITY_CLAIMED_KG);
    APEX_JSON.WRITE('unit_price', R.UNIT_PRICE);
    APEX_JSON.WRITE('total_price', R.TOTAL_PRICE);
    APEX_JSON.WRITE('currency_code', R.CURRENCY_CODE);
    APEX_JSON.WRITE('claim_status', R.CLAIM_STATUS);
    APEX_JSON.WRITE('claimed_at', R.CLAIMED_AT);
    APEX_JSON.WRITE('collection_deadline', R.COLLECTION_DEADLINE, TRUE);
    APEX_JSON.WRITE('collected_at', R.COLLECTED_AT, TRUE);
    APEX_JSON.WRITE('pickup_code', R.PICKUP_CODE, TRUE);
    APEX_JSON.WRITE('payment_status', R.PAYMENT_STATUS, TRUE);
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
    IF L_ERROR_CODE IN (-20990, -20991, -20992, -20993) THEN
      SEND_ERROR(401, 'Your sign-in session is invalid or expired. Sign in again.');
    ELSIF L_ERROR_CODE = -20804 THEN
      SEND_ERROR(403, 'A verified provider account is required.');
    ELSE
      SEND_ERROR(500, 'Oracle could not load your provider dashboard.');
    END IF;
END;
~'
  );

  ORDS.DEFINE_TEMPLATE(
    p_module_name => 'zwe',
    p_pattern => 'pickup/confirm',
    p_comments => 'Confirm a provider pickup using body-token authentication'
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
    OWA_UTIL.MIME_HEADER('application/json', FALSE);
    OWA_UTIL.HTTP_HEADER_CLOSE;
    L_LENGTH := DBMS_LOB.GETLENGTH(L_BODY);
    WHILE L_POSITION <= L_LENGTH LOOP
      HTP.PRN(DBMS_LOB.SUBSTR(L_BODY, 32767, L_POSITION));
      L_POSITION := L_POSITION + 32767;
    END LOOP;
    APEX_JSON.FREE_OUTPUT;
  END;

  PROCEDURE SEND_ERROR(P_STATUS NUMBER, P_MESSAGE VARCHAR2) IS
  BEGIN
    APEX_JSON.INITIALIZE_CLOB_OUTPUT;
    APEX_JSON.OPEN_OBJECT;
    APEX_JSON.WRITE('success', FALSE);
    APEX_JSON.WRITE('message', P_MESSAGE);
    APEX_JSON.CLOSE_OBJECT;
    L_BODY := APEX_JSON.GET_CLOB_OUTPUT;
    SEND_BODY(P_STATUS);
  END;
BEGIN
  J := JSON_OBJECT_T.PARSE(:body_text);
  IF NOT J.HAS('token') THEN
    RAISE_APPLICATION_ERROR(-20990, 'Missing authentication token.');
  END IF;
  L_PICKUP_CODE := UPPER(TRIM(J.GET_STRING('pickup_code')));
  IF L_PICKUP_CODE IS NULL OR LENGTH(L_PICKUP_CODE) > 64 THEN
    SEND_ERROR(400, 'Enter a valid pickup code.');
    RETURN;
  END IF;

  ZWE_RESOLVE_AUTH_ACCOUNT(
    ZWE_ORDS_AUTH_SUBJECT_FROM_TOKEN(J.GET_STRING('token')),
    L_ROLE,
    L_PROVIDER_ID,
    L_RECEIVER_ID
  );
  IF L_ROLE <> 'PROVIDER' OR L_PROVIDER_ID IS NULL THEN
    RAISE_APPLICATION_ERROR(-20806, 'Provider account required.');
  END IF;

  ZWE_CONFIRM_PICKUP(L_PICKUP_CODE, L_PROVIDER_ID);
  COMMIT;
  APEX_JSON.INITIALIZE_CLOB_OUTPUT;
  APEX_JSON.OPEN_OBJECT;
  APEX_JSON.WRITE('success', TRUE);
  APEX_JSON.WRITE('claim_status', 'COLLECTED');
  APEX_JSON.CLOSE_OBJECT;
  L_BODY := APEX_JSON.GET_CLOB_OUTPUT;
  SEND_BODY(200);
EXCEPTION
  WHEN OTHERS THEN
    L_ERROR_CODE := SQLCODE;
    ROLLBACK;
    IF L_ERROR_CODE IN (-20990, -20991, -20992, -20993) THEN
      SEND_ERROR(401, 'Your sign-in session is invalid or expired. Sign in again.');
    ELSIF L_ERROR_CODE = -20806 OR L_ERROR_CODE = -20301 THEN
      SEND_ERROR(403, 'A verified, active provider account is required.');
    ELSIF L_ERROR_CODE IN (-20302, -20303, -20304) THEN
      SEND_ERROR(409, 'Pickup code not found, already used, expired, or not for your listings.');
    ELSE
      SEND_ERROR(500, 'Oracle could not confirm this pickup.');
    END IF;
END;
~'
  );

  COMMIT;
END;
/
