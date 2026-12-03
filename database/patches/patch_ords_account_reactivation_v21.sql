-- Add an admin-only endpoint for reactivating deactivated provider/client
-- accounts. Deleted (tombstoned) accounts cannot be restored by this endpoint.
-- Upload and run this new filename after the V6 account schema and V5 admin
-- body-token handlers. Do not edit or rerun an older SQL Workshop file.

SET DEFINE OFF
WHENEVER SQLERROR EXIT SQL.SQLCODE ROLLBACK

BEGIN
  ORDS.DEFINE_TEMPLATE(
    p_module_name => 'zwe',
    p_pattern => 'admin/account-reactivate',
    p_comments => 'Reactivate an inactive provider or client account'
  );

  ORDS.DEFINE_HANDLER(
    p_module_name => 'zwe',
    p_pattern => 'admin/account-reactivate',
    p_method => 'POST',
    p_source_type => ORDS.source_type_plsql,
    p_mimes_allowed => 'application/json',
    p_source => q'~
DECLARE
  J JSON_OBJECT_T;
  L_TOKEN VARCHAR2(4000);
  L_SUBJECT VARCHAR2(320);
  L_ROLE VARCHAR2(20);
  L_AUTH_PROVIDER_ID NUMBER;
  L_AUTH_RECEIVER_ID NUMBER;
  L_ACCOUNT_TYPE VARCHAR2(20);
  L_ACCOUNT_ID NUMBER;
  L_ACCOUNT_STATUS VARCHAR2(20);
  L_TOMBSTONE_COUNT NUMBER;
  L_ERROR_CODE NUMBER;

  PROCEDURE SEND_JSON(P_BODY VARCHAR2) IS
  BEGIN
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
  IF L_TOKEN IS NULL OR TRIM(L_TOKEN) IS NULL THEN
    RAISE_APPLICATION_ERROR(-20990, 'Missing authentication token.');
  END IF;

  L_SUBJECT := ZWE_ORDS_AUTH_SUBJECT_FROM_TOKEN(L_TOKEN);
  ZWE_RESOLVE_AUTH_ACCOUNT(
    L_SUBJECT,
    L_ROLE,
    L_AUTH_PROVIDER_ID,
    L_AUTH_RECEIVER_ID
  );

  IF L_ROLE IS NULL OR L_ROLE <> 'ADMIN' THEN
    :status_code := 403;
    SEND_JSON('{"success":false,"message":"Administrator access required."}');
    RETURN;
  END IF;

  L_ACCOUNT_TYPE := UPPER(TRIM(J.GET_STRING('accountType')));
  L_ACCOUNT_ID := J.GET_NUMBER('accountId');
  IF L_ACCOUNT_TYPE IS NULL
     OR L_ACCOUNT_TYPE NOT IN ('PROVIDER', 'CLIENT')
     OR L_ACCOUNT_ID IS NULL
     OR L_ACCOUNT_ID <= 0 THEN
    :status_code := 400;
    SEND_JSON('{"success":false,"message":"A valid account type and ID are required."}');
    RETURN;
  END IF;

  IF L_ACCOUNT_TYPE = 'PROVIDER' THEN
    SELECT ACCOUNT_STATUS
      INTO L_ACCOUNT_STATUS
      FROM ZWE_PROVIDERS
     WHERE PROVIDER_ID = L_ACCOUNT_ID
     FOR UPDATE;

    SELECT COUNT(*)
      INTO L_TOMBSTONE_COUNT
      FROM ZWE_ACCOUNT_TOMBSTONES
     WHERE ACCOUNT_TYPE = 'PROVIDER'
       AND ACCOUNT_ID = L_ACCOUNT_ID;

    IF L_TOMBSTONE_COUNT > 0 THEN
      :status_code := 409;
      SEND_JSON('{"success":false,"message":"Deleted accounts cannot be reactivated."}');
      RETURN;
    ELSIF L_ACCOUNT_STATUS <> 'INACTIVE' THEN
      :status_code := 409;
      SEND_JSON('{"success":false,"message":"Only inactive accounts can be reactivated."}');
      RETURN;
    END IF;

    UPDATE ZWE_PROVIDERS
       SET ACCOUNT_STATUS = 'ACTIVE',
           UPDATED_AT = SYSTIMESTAMP
     WHERE PROVIDER_ID = L_ACCOUNT_ID;

    UPDATE ZWE_USER_ACCOUNTS
       SET IS_ACTIVE = 'Y'
     WHERE PROVIDER_ID = L_ACCOUNT_ID
       AND ACCOUNT_ROLE = 'PROVIDER';
    IF SQL%ROWCOUNT = 0 THEN
      RAISE_APPLICATION_ERROR(-20970, 'The account login mapping is missing.');
    END IF;

    UPDATE ZWE_DEMO_CREDENTIALS
       SET IS_ACTIVE = 'Y'
     WHERE PROVIDER_ID = L_ACCOUNT_ID
       AND ACCOUNT_ROLE = 'PROVIDER';
    IF SQL%ROWCOUNT = 0 THEN
      RAISE_APPLICATION_ERROR(-20970, 'The account credentials are missing.');
    END IF;
  ELSE
    SELECT ACCOUNT_STATUS
      INTO L_ACCOUNT_STATUS
      FROM ZWE_RECEIVERS
     WHERE RECEIVER_ID = L_ACCOUNT_ID
     FOR UPDATE;

    SELECT COUNT(*)
      INTO L_TOMBSTONE_COUNT
      FROM ZWE_ACCOUNT_TOMBSTONES
     WHERE ACCOUNT_TYPE = 'CLIENT'
       AND ACCOUNT_ID = L_ACCOUNT_ID;

    IF L_TOMBSTONE_COUNT > 0 THEN
      :status_code := 409;
      SEND_JSON('{"success":false,"message":"Deleted accounts cannot be reactivated."}');
      RETURN;
    ELSIF L_ACCOUNT_STATUS <> 'INACTIVE' THEN
      :status_code := 409;
      SEND_JSON('{"success":false,"message":"Only inactive accounts can be reactivated."}');
      RETURN;
    END IF;

    UPDATE ZWE_RECEIVERS
       SET ACCOUNT_STATUS = 'ACTIVE',
           UPDATED_AT = SYSTIMESTAMP
     WHERE RECEIVER_ID = L_ACCOUNT_ID;

    UPDATE ZWE_USER_ACCOUNTS
       SET IS_ACTIVE = 'Y'
     WHERE RECEIVER_ID = L_ACCOUNT_ID
       AND ACCOUNT_ROLE = 'RECEIVER';
    IF SQL%ROWCOUNT = 0 THEN
      RAISE_APPLICATION_ERROR(-20970, 'The account login mapping is missing.');
    END IF;

    UPDATE ZWE_DEMO_CREDENTIALS
       SET IS_ACTIVE = 'Y'
     WHERE RECEIVER_ID = L_ACCOUNT_ID
       AND ACCOUNT_ROLE = 'RECEIVER';
    IF SQL%ROWCOUNT = 0 THEN
      RAISE_APPLICATION_ERROR(-20970, 'The account credentials are missing.');
    END IF;
  END IF;

  COMMIT;
  SEND_JSON('{"success":true,"accountStatus":"ACTIVE"}');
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
    ELSIF L_ERROR_CODE = -20970 THEN
      :status_code := 409;
      SEND_JSON('{"success":false,"message":"Account login credentials are incomplete; the account was not reactivated."}');
    ELSE
      :status_code := 500;
      SEND_JSON('{"success":false,"message":"Oracle could not reactivate the account."}');
    END IF;
END;
~'
  );

  COMMIT;
END;
/
