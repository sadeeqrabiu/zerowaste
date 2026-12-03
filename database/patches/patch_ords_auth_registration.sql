-- Install after schema_pl_ords.sql in the WKSP_ZEROWASTEEXCHANGE schema.
-- Adds the registration route and repairs auth/login's request-body binding.
--
-- POST /auth/register
-- {
--   "accountType": "PROVIDER" | "CLIENT",
--   "name": "...",
--   "subType": "HOTEL" | "NGO" | ...,
--   "contactName": "...",
--   "email": "...",
--   "password": "...",
--   "phone": "...",
--   "address": "...",
--   "latitude": -20.1609,
--   "longitude": 57.5012
-- }
--
-- Registration uses the existing ZWE_DEMO_REGISTER_* procedures. Those store
-- SHA-256 password hashes and issue demo tokens; this auth scheme is for demo
-- use only. Use OCI IAM/OAuth and a password-hashing KDF before production.

BEGIN
  ORDS.DEFINE_TEMPLATE(
    p_module_name => 'zwe',
    p_pattern => 'auth/register',
    p_comments => 'Create a pending provider or receiver account'
  );

  ORDS.DEFINE_HANDLER(
    p_module_name => 'zwe',
    p_pattern => 'auth/register',
    p_method => 'POST',
    p_source_type => ORDS.source_type_plsql,
    p_mimes_allowed => 'application/json',
    p_source => q'~
DECLARE
  J JSON_OBJECT_T;
  V_ACCOUNT_TYPE VARCHAR2(20);
  V_NAME VARCHAR2(200);
  V_SUBTYPE VARCHAR2(40);
  V_CONTACT_NAME VARCHAR2(150);
  V_EMAIL VARCHAR2(320);
  V_PASSWORD VARCHAR2(4000);
  V_PHONE VARCHAR2(30);
  V_ADDRESS VARCHAR2(500);
  V_LATITUDE NUMBER;
  V_LONGITUDE NUMBER;
  V_PROVIDER_ID NUMBER;
  V_RECEIVER_ID NUMBER;

  PROCEDURE SEND_JSON(P_BODY VARCHAR2) IS
  BEGIN
    OWA_UTIL.MIME_HEADER('application/json', FALSE);
    OWA_UTIL.HTTP_HEADER_CLOSE;
    HTP.P(P_BODY);
  END;
BEGIN
  J := JSON_OBJECT_T.PARSE(:body_text);
  V_ACCOUNT_TYPE := UPPER(TRIM(J.GET_STRING('accountType')));
  V_NAME := TRIM(J.GET_STRING('name'));
  V_SUBTYPE := UPPER(TRIM(J.GET_STRING('subType')));
  V_CONTACT_NAME := SUBSTR(NVL(TRIM(J.GET_STRING('contactName')), V_NAME), 1, 150);
  V_EMAIL := LOWER(TRIM(J.GET_STRING('email')));
  V_PASSWORD := J.GET_STRING('password');
  V_PHONE := J.GET_STRING('phone');
  V_ADDRESS := NVL(TRIM(J.GET_STRING('address')), 'Port Louis, Mauritius');
  V_LATITUDE := J.GET_NUMBER('latitude');
  V_LONGITUDE := J.GET_NUMBER('longitude');

  IF V_NAME IS NULL OR V_EMAIL IS NULL OR V_PASSWORD IS NULL
     OR LENGTH(V_PASSWORD) < 8 THEN
    :status_code := 400;
    SEND_JSON('{"success":false,"message":"Name, email, and a password of at least 8 characters are required."}');
  ELSIF V_ACCOUNT_TYPE = 'PROVIDER' THEN
    IF V_SUBTYPE NOT IN ('HOTEL','RESTAURANT','BAKERY','SUPERMARKET','CAFE','OTHER') THEN
      :status_code := 400;
      SEND_JSON('{"success":false,"message":"Invalid provider type."}');
    ELSE
      ZWE_DEMO_REGISTER_PROVIDER(
        V_NAME, V_SUBTYPE, V_CONTACT_NAME, V_EMAIL, V_PASSWORD, V_PHONE,
        V_ADDRESS, V_LATITUDE, V_LONGITUDE, NULL, V_PROVIDER_ID
      );
      :status_code := 201;
      SEND_JSON(JSON_OBJECT(
        'success' VALUE TRUE,
        'accountType' VALUE V_ACCOUNT_TYPE,
        'providerId' VALUE V_PROVIDER_ID,
        'receiverId' VALUE V_RECEIVER_ID,
        'verificationStatus' VALUE 'PENDING',
        'accountStatus' VALUE 'ACTIVE'
      ));
    END IF;
  ELSIF V_ACCOUNT_TYPE = 'CLIENT' THEN
    IF V_SUBTYPE NOT IN ('NGO','CHARITY','SHELTER','COMMUNITY_KITCHEN','INDIVIDUAL') THEN
      :status_code := 400;
      SEND_JSON('{"success":false,"message":"Invalid client type."}');
    ELSE
      ZWE_DEMO_REGISTER_RECEIVER(
        V_NAME, V_SUBTYPE, V_CONTACT_NAME, V_EMAIL, V_PASSWORD, V_PHONE,
        V_ADDRESS, V_LATITUDE, V_LONGITUDE, NULL, V_RECEIVER_ID
      );
      :status_code := 201;
      SEND_JSON(JSON_OBJECT(
        'success' VALUE TRUE,
        'accountType' VALUE V_ACCOUNT_TYPE,
        'providerId' VALUE V_PROVIDER_ID,
        'receiverId' VALUE V_RECEIVER_ID,
        'verificationStatus' VALUE 'PENDING',
        'accountStatus' VALUE 'ACTIVE'
      ));
    END IF;
  ELSE
    :status_code := 400;
    SEND_JSON('{"success":false,"message":"Account type must be PROVIDER or CLIENT."}');
  END IF;
EXCEPTION
  WHEN DUP_VAL_ON_INDEX THEN
    ROLLBACK;
    :status_code := 409;
    SEND_JSON('{"success":false,"message":"An account with this email already exists."}');
  WHEN OTHERS THEN
    ROLLBACK;
    :status_code := 400;
    SEND_JSON('{"success":false,"message":"Oracle could not register this account. Check the submitted fields and database constraints."}');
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

-- Safe route check (must return 404 until a successful registration):
-- SELECT EMAIL FROM ZWE_PROVIDERS WHERE EMAIL='test@example.invalid';
