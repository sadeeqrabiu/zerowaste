-- Re-register the claim endpoint to authenticate with the signed token in the
-- JSON body. This works when ORDS does not expose request headers to PL/SQL.
-- Requires ZWE_ORDS_AUTH_SUBJECT_FROM_BODY from patch_ords_admin_body_auth_v5.sql.
-- Safe to rerun; this does not change or delete existing claims or listings.

SET DEFINE OFF
WHENEVER SQLERROR EXIT SQL.SQLCODE ROLLBACK

BEGIN
  ORDS.DEFINE_TEMPLATE(
    p_module_name => 'zwe',
    p_pattern => 'claims/',
    p_comments => 'Authenticated receiver food claims using body-token auth'
  );

  ORDS.DEFINE_HANDLER(
    p_module_name => 'zwe',
    p_pattern => 'claims/',
    p_method => 'POST',
    p_source_type => ORDS.source_type_plsql,
    p_mimes_allowed => 'application/json',
    p_source => q'~
DECLARE
  L_JSON JSON_OBJECT_T;
  L_FOOD_ID NUMBER;
  L_QTY NUMBER;
  L_CLAIM_ID NUMBER;
  L_CODE VARCHAR2(64);
  L_ROLE VARCHAR2(20);
  L_PROVIDER_ID NUMBER;
  L_RECEIVER_ID NUMBER;
  L_ERROR_CODE NUMBER;

  PROCEDURE SEND_RESPONSE(P_STATUS NUMBER, P_BODY CLOB) IS
  BEGIN
    :status_code := P_STATUS;
    OWA_UTIL.MIME_HEADER('application/json', FALSE);
    HTP.P('Cache-Control: no-store');
    OWA_UTIL.HTTP_HEADER_CLOSE;
    HTP.P(P_BODY);
  END;

  PROCEDURE SEND_ERROR(P_STATUS NUMBER, P_MESSAGE VARCHAR2) IS
  BEGIN
    SEND_RESPONSE(
      P_STATUS,
      JSON_OBJECT('success' VALUE FALSE, 'message' VALUE P_MESSAGE RETURNING CLOB)
    );
  END;
BEGIN
  L_JSON := JSON_OBJECT_T.PARSE(:body_text);
  ZWE_RESOLVE_AUTH_ACCOUNT(
    ZWE_ORDS_AUTH_SUBJECT_FROM_BODY(:body_text),
    L_ROLE,
    L_PROVIDER_ID,
    L_RECEIVER_ID
  );

  IF L_ROLE <> 'RECEIVER' OR L_RECEIVER_ID IS NULL THEN
    SEND_ERROR(403, 'Sign in with a receiver account to claim food.');
    RETURN;
  END IF;

  L_FOOD_ID := L_JSON.GET_NUMBER('food_id');
  L_QTY := L_JSON.GET_NUMBER('quantity_kg');
  ZWE_CLAIM_FOOD(L_FOOD_ID, L_RECEIVER_ID, L_QTY, L_CODE, L_CLAIM_ID);
  COMMIT;

  SEND_RESPONSE(
    201,
    JSON_OBJECT(
      'claim_id' VALUE L_CLAIM_ID,
      'pickup_code' VALUE L_CODE,
      'claim_status' VALUE 'RESERVED'
      RETURNING CLOB
    )
  );
EXCEPTION
  WHEN OTHERS THEN
    L_ERROR_CODE := SQLCODE;
    ROLLBACK;
    IF L_ERROR_CODE IN (-20990, -20991, -20992, -20993, -20001) THEN
      SEND_ERROR(401, 'Your sign-in token is missing or expired. Sign in again.');
    ELSIF L_ERROR_CODE IN (-20202, -20801) THEN
      SEND_ERROR(403, 'Your receiver account must be verified and active to claim food.');
    ELSIF L_ERROR_CODE = -20204 THEN
      SEND_ERROR(409, 'The available quantity changed. Refresh the listing and try again.');
    ELSIF L_ERROR_CODE IN (-20203, -20205) THEN
      SEND_ERROR(409, 'This listing is no longer available. Refresh the marketplace.');
    ELSIF L_ERROR_CODE = -20201 THEN
      SEND_ERROR(400, 'Enter a quantity greater than zero.');
    ELSE
      SEND_ERROR(500, 'The claim could not be completed. Please try again or contact support.');
    END IF;
END;
~'
  );
END;
/

COMMIT;
