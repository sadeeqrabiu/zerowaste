-- Adds current-password verification for provider and receiver self-service
-- password changes. Passwords are never returned or written to application logs.
-- Run after the V5 token helper, V6 account/credential schema, and V15 profile
-- handlers. Upload this new filename; do not rerun an older SQL Workshop file.

SET DEFINE OFF
WHENEVER SQLERROR EXIT SQL.SQLCODE ROLLBACK

BEGIN
  ORDS.DEFINE_TEMPLATE(
    p_module_name => 'zwe',
    p_pattern => 'profile/me/password',
    p_comments => 'Change the authenticated provider or receiver password'
  );

  ORDS.DEFINE_HANDLER(
    p_module_name => 'zwe',
    p_pattern => 'profile/me/password',
    p_method => 'POST',
    p_source_type => ORDS.source_type_plsql,
    p_mimes_allowed => 'application/json',
    p_source => q'~
DECLARE
  J JSON_OBJECT_T;
  L_TOKEN VARCHAR2(4000);
  L_SUBJECT VARCHAR2(320);
  L_ROLE VARCHAR2(20);
  L_PROVIDER_ID NUMBER;
  L_RECEIVER_ID NUMBER;
  L_CURRENT_PASSWORD VARCHAR2(4000);
  L_NEW_PASSWORD VARCHAR2(4000);
  L_CURRENT_HASH RAW(32);
  L_NEW_HASH RAW(32);
  L_STORED_HASH RAW(32);
  L_ACCOUNT_STATUS VARCHAR2(20);
  L_ERROR_CODE NUMBER;
  L_STATUS NUMBER;
  L_MESSAGE VARCHAR2(300);

  PROCEDURE SEND_JSON(P_STATUS NUMBER, P_BODY VARCHAR2) IS
  BEGIN
    :status_code := P_STATUS;
    OWA_UTIL.MIME_HEADER('application/json', FALSE);
    OWA_UTIL.HTTP_HEADER_CLOSE;
    HTP.P(P_BODY);
  END;
BEGIN
  J := JSON_OBJECT_T.PARSE(:body_text);
  IF J IS NULL OR NOT J.HAS('token') THEN
    RAISE_APPLICATION_ERROR(-20990, 'Missing authentication token.');
  END IF;
  L_TOKEN := J.GET_STRING('token');
  IF L_TOKEN IS NULL THEN
    RAISE_APPLICATION_ERROR(-20990, 'Missing authentication token.');
  END IF;

  L_SUBJECT := ZWE_ORDS_AUTH_SUBJECT_FROM_TOKEN(L_TOKEN);
  ZWE_RESOLVE_AUTH_ACCOUNT(
    L_SUBJECT,
    L_ROLE,
    L_PROVIDER_ID,
    L_RECEIVER_ID
  );
  IF L_ROLE IS NULL OR L_ROLE NOT IN ('PROVIDER', 'RECEIVER') THEN
    RAISE_APPLICATION_ERROR(-20001, 'Provider or receiver account required.');
  END IF;

  L_CURRENT_PASSWORD := J.GET_STRING('current_password');
  L_NEW_PASSWORD := J.GET_STRING('new_password');
  IF L_CURRENT_PASSWORD IS NULL OR LENGTH(L_CURRENT_PASSWORD) = 0
     OR LENGTH(L_CURRENT_PASSWORD) > 4000
     OR L_NEW_PASSWORD IS NULL
     OR LENGTH(L_NEW_PASSWORD) < 8
     OR LENGTH(L_NEW_PASSWORD) > 4000 THEN
    RAISE_APPLICATION_ERROR(-20980, 'Password fields are invalid.');
  END IF;

  IF L_ROLE = 'PROVIDER' THEN
    SELECT ACCOUNT_STATUS
      INTO L_ACCOUNT_STATUS
      FROM ZWE_PROVIDERS
     WHERE PROVIDER_ID = L_PROVIDER_ID
     FOR UPDATE;
    IF L_ACCOUNT_STATUS <> 'ACTIVE' THEN
      RAISE_APPLICATION_ERROR(-20984, 'Account is inactive.');
    END IF;

    SELECT PASSWORD_HASH
      INTO L_STORED_HASH
      FROM ZWE_DEMO_CREDENTIALS
     WHERE EMAIL_NORMALIZED = L_SUBJECT
       AND ACCOUNT_ROLE = 'PROVIDER'
       AND PROVIDER_ID = L_PROVIDER_ID
       AND IS_ACTIVE = 'Y'
     FOR UPDATE;
  ELSE
    SELECT ACCOUNT_STATUS
      INTO L_ACCOUNT_STATUS
      FROM ZWE_RECEIVERS
     WHERE RECEIVER_ID = L_RECEIVER_ID
     FOR UPDATE;
    IF L_ACCOUNT_STATUS <> 'ACTIVE' THEN
      RAISE_APPLICATION_ERROR(-20984, 'Account is inactive.');
    END IF;

    SELECT PASSWORD_HASH
      INTO L_STORED_HASH
      FROM ZWE_DEMO_CREDENTIALS
     WHERE EMAIL_NORMALIZED = L_SUBJECT
       AND ACCOUNT_ROLE = 'RECEIVER'
       AND RECEIVER_ID = L_RECEIVER_ID
       AND IS_ACTIVE = 'Y'
     FOR UPDATE;
  END IF;

  L_CURRENT_HASH := STANDARD_HASH(L_CURRENT_PASSWORD, 'SHA256');
  IF L_CURRENT_HASH <> L_STORED_HASH THEN
    RAISE_APPLICATION_ERROR(-20983, 'Current password is incorrect.');
  END IF;
  L_NEW_HASH := STANDARD_HASH(L_NEW_PASSWORD, 'SHA256');
  IF L_NEW_HASH = L_STORED_HASH THEN
    RAISE_APPLICATION_ERROR(-20982, 'Choose a different password.');
  END IF;

  UPDATE ZWE_DEMO_CREDENTIALS
     SET PASSWORD_HASH = L_NEW_HASH
   WHERE EMAIL_NORMALIZED = L_SUBJECT
     AND ACCOUNT_ROLE = L_ROLE
     AND IS_ACTIVE = 'Y'
     AND (
       (L_ROLE = 'PROVIDER' AND PROVIDER_ID = L_PROVIDER_ID)
       OR (L_ROLE = 'RECEIVER' AND RECEIVER_ID = L_RECEIVER_ID)
     );
  IF SQL%ROWCOUNT <> 1 THEN
    RAISE_APPLICATION_ERROR(-20984, 'Account is inactive.');
  END IF;

  COMMIT;
  SEND_JSON(200, '{"success":true}');
EXCEPTION
  WHEN NO_DATA_FOUND THEN
    ROLLBACK;
    SEND_JSON(403, '{"success":false,"message":"This account is inactive or is not eligible to change its password."}');
  WHEN OTHERS THEN
    L_ERROR_CODE := SQLCODE;
    ROLLBACK;
    IF L_ERROR_CODE IN (-20990, -20991, -20992, -20993) THEN
      L_STATUS := 401;
      L_MESSAGE := CASE L_ERROR_CODE
        WHEN -20990 THEN 'Oracle did not receive a sign-in token. Sign in again.'
        WHEN -20991 THEN 'Oracle received a malformed sign-in token. Sign in again.'
        WHEN -20992 THEN 'Oracle rejected the token signature. Sign in again.'
        ELSE 'Your sign-in session expired. Sign in again.'
      END;
    ELSIF L_ERROR_CODE = -20983 THEN
      L_STATUS := 400;
      L_MESSAGE := 'Your current password is incorrect.';
    ELSIF L_ERROR_CODE = -20982 THEN
      L_STATUS := 400;
      L_MESSAGE := 'Choose a new password different from your current one.';
    ELSIF L_ERROR_CODE = -20980 THEN
      L_STATUS := 400;
      L_MESSAGE := 'Enter a current password and a new password of at least 8 characters.';
    ELSIF L_ERROR_CODE IN (-20984, -20001) THEN
      L_STATUS := 403;
      L_MESSAGE := 'This account is inactive or is not eligible to change its password.';
    ELSE
      L_STATUS := 500;
      L_MESSAGE := 'Oracle could not update your password.';
    END IF;
    SEND_JSON(L_STATUS, JSON_OBJECT(
      'success' VALUE FALSE,
      'message' VALUE L_MESSAGE
    ));
END;
~'
  );

  COMMIT;
END;
/
