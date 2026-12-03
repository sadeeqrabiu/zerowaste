-- Install as WKSP_ZEROWASTEEXCHANGE when admin/overview is not registered.
-- Adds the protected ORDS endpoint consumed by the admin dashboard.

BEGIN
  ORDS.DEFINE_TEMPLATE(
    p_module_name => 'zwe',
    p_pattern => 'admin/overview',
    p_comments => 'Admin dashboard overview'
  );

  ORDS.DEFINE_HANDLER(
    p_module_name => 'zwe',
    p_pattern => 'admin/overview',
    p_method => 'GET',
    p_source_type => ORDS.source_type_collection_feed,
    p_source => q'~
DECLARE
  L_ROLE VARCHAR2(20);
  L_PROVIDER_ID NUMBER;
  L_RECEIVER_ID NUMBER;
  L_ERROR_CODE NUMBER;
BEGIN
  ZWE_RESOLVE_AUTH_ACCOUNT(
    ZWE_ORDS_AUTH_SUBJECT(),L_ROLE,L_PROVIDER_ID,L_RECEIVER_ID
  );
  IF L_ROLE IS NULL OR L_ROLE <> 'ADMIN' THEN
    :status_code := 403;
    OPEN :result FOR SELECT 1 AS EMPTY FROM DUAL WHERE 1=0;
  ELSE
    OPEN :result FOR
      SELECT PROVIDER_COUNT,RECEIVER_COUNT,FOOD_LISTINGS,TOTAL_CLAIMS,
             CONFIRMED_KG_DIVERTED
        FROM ZWE_ADMIN_OVERVIEW_V;
  END IF;
EXCEPTION
  WHEN OTHERS THEN
    L_ERROR_CODE := SQLCODE;
    IF L_ERROR_CODE IN (-20990,-20991,-20992,-20993,-20001) THEN
      :status_code := 401;
    ELSE
      :status_code := 500;
    END IF;
    OPEN :result FOR SELECT 1 AS EMPTY FROM DUAL WHERE 1=0;
END;
~'
  );

  COMMIT;
END;
/
