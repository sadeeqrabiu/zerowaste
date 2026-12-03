-- Re-register the admin GET handlers as PL/SQL handlers.
-- Run as WKSP_ZEROWASTEEXCHANGE after patch_ords_admin_accounts.sql.
-- This avoids Collection Query cursor handling for these procedural handlers.

BEGIN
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
    ZWE_ORDS_AUTH_SUBJECT(), L_ROLE, L_PROVIDER_ID, L_RECEIVER_ID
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
    IF L_ERROR_CODE IN (-20990, -20991, -20992, -20993, -20001) THEN
      :status_code := 401;
      WRITE_ERROR('A valid Oracle admin session is required.');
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
  L_ERROR_CODE NUMBER;
  L_PROVIDER_COUNT NUMBER;
  L_RECEIVER_COUNT NUMBER;
  L_FOOD_LISTINGS NUMBER;
  L_TOTAL_CLAIMS NUMBER;
  L_CONFIRMED_KG_DIVERTED NUMBER;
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
    ZWE_ORDS_AUTH_SUBJECT(), L_ROLE, L_PROVIDER_ID, L_RECEIVER_ID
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
    IF L_ERROR_CODE IN (-20990, -20991, -20992, -20993, -20001) THEN
      :status_code := 401;
      WRITE_ERROR('A valid Oracle admin session is required.');
    ELSE
      :status_code := 500;
      WRITE_ERROR('Oracle could not load the admin overview.');
    END IF;
END;
~'
  );

  COMMIT;
END;
/
