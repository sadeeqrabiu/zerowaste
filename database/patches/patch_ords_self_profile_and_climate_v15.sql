-- FINAL CONSOLIDATED V15 PATCH - Zero Waste Exchange
-- Includes: body-token claim handler, current derived-insights handlers, and
-- authenticated self-profile, sourced CO2e timeline, and persistent receiver
-- claim-history handlers.
-- Uses APEX_JSON CLOB output for claim and profile handlers to avoid ORDS 555
-- response failures. Auth errors distinguish expired sessions from unlinked
-- accounts and report the specific token validation failure; unexpected claim
-- errors include the Oracle error code. Claim and profile-update handlers
-- authenticate from their already parsed JSON body to avoid rereading the
-- ORDS :body_text bind. Receiver claim history also uses body-token auth so it
-- can be loaded after a new sign-in when ORDS does not expose request headers.
-- Run this single file instead of separately running the v9 and split v10-v14 patches.
-- Prerequisites: schema/v6 showcase and impact-factor views, v5 body-token
-- authentication helpers, and v8.1 profile-photo/media handlers must be installed.
-- This patch re-registers ORDS routes; it does not reset or delete listings,
-- claims, accounts, images, or other application data.
-- Safe to rerun after correcting any reported SQL/ORDS error.

-- === Authenticated claims (replaces the existing POST claims handler) ===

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
  L_JSON := JSON_OBJECT_T.PARSE(:body_text);
  IF NOT L_JSON.HAS('token') THEN
    RAISE_APPLICATION_ERROR(-20990, 'Missing authentication token.');
  END IF;
  ZWE_RESOLVE_AUTH_ACCOUNT(
    ZWE_ORDS_AUTH_SUBJECT_FROM_TOKEN(L_JSON.GET_STRING('token')),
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

  APEX_JSON.INITIALIZE_CLOB_OUTPUT;
  APEX_JSON.OPEN_OBJECT;
  APEX_JSON.WRITE('claim_id', L_CLAIM_ID);
  APEX_JSON.WRITE('pickup_code', L_CODE);
  APEX_JSON.WRITE('claim_status', 'RESERVED');
  APEX_JSON.CLOSE_OBJECT;
  L_BODY := APEX_JSON.GET_CLOB_OUTPUT;
  SEND_BODY(201);
EXCEPTION
  WHEN OTHERS THEN
    L_ERROR_CODE := SQLCODE;
    ROLLBACK;
    IF L_ERROR_CODE = -20990 THEN
      SEND_ERROR(401, 'Oracle did not receive a sign-in token. Sign in again and retry.');
    ELSIF L_ERROR_CODE = -20991 THEN
      SEND_ERROR(401, 'Oracle received a malformed sign-in token. Sign in again and retry.');
    ELSIF L_ERROR_CODE = -20992 THEN
      SEND_ERROR(
        401,
        'Oracle rejected the sign-in token signature. Sign in again and confirm the app uses one Oracle endpoint.'
      );
    ELSIF L_ERROR_CODE = -20993 THEN
      SEND_ERROR(401, 'Your sign-in session expired. Sign in again.');
    ELSIF L_ERROR_CODE = -20001 THEN
      SEND_ERROR(403, 'This sign-in is not linked to an active Zero Waste Exchange account.');
    ELSIF L_ERROR_CODE IN (-20202, -20801) THEN
      SEND_ERROR(403, 'Your receiver account must be verified and active to claim food.');
    ELSIF L_ERROR_CODE = -20204 THEN
      SEND_ERROR(409, 'The available quantity changed. Refresh the listing and try again.');
    ELSIF L_ERROR_CODE IN (-20203, -20205) THEN
      SEND_ERROR(409, 'This listing is no longer available. Refresh the marketplace.');
    ELSIF L_ERROR_CODE = -20201 THEN
      SEND_ERROR(400, 'Enter a quantity greater than zero.');
    ELSE
      SEND_ERROR(
        500,
        'The claim could not be completed (Oracle error ORA-' ||
          TO_CHAR(ABS(L_ERROR_CODE), 'FM00000') ||
          '). Please contact support.'
      );
    END IF;
END;
~'
  );
END;
/

COMMIT;


-- === Updated v9 derived insights (re-registers the five insight endpoints) ===

-- Adds aggregate insight endpoints for the public Impact dashboard.
-- Run as the ORDS-enabled schema owner after the v6 showcase patch.
-- All claims and impact estimates are derived from Oracle records and configured factors.

SET DEFINE OFF
WHENEVER SQLERROR EXIT SQL.SQLCODE ROLLBACK

BEGIN
  ORDS.DEFINE_TEMPLATE(
    p_module_name => 'zwe',
    p_pattern => 'insights/summary',
    p_comments => 'Aggregate recovery, response, reliability, and impact metrics'
  );
  ORDS.DEFINE_TEMPLATE(
    p_module_name => 'zwe',
    p_pattern => 'insights/categories',
    p_comments => 'Recovery performance by food category'
  );
  ORDS.DEFINE_TEMPLATE(
    p_module_name => 'zwe',
    p_pattern => 'insights/localities',
    p_comments => 'Observed supply and claim activity by pickup locality'
  );
  ORDS.DEFINE_TEMPLATE(
    p_module_name => 'zwe',
    p_pattern => 'insights/at-risk',
    p_comments => 'Open listings ranked by estimated unclaimed quantity'
  );
  ORDS.DEFINE_TEMPLATE(
    p_module_name => 'zwe',
    p_pattern => 'insights/factors',
    p_comments => 'Impact factors and citations used for confirmed pickups'
  );

  ORDS.DEFINE_HANDLER(
    p_module_name => 'zwe',
    p_pattern => 'insights/summary',
    p_method => 'GET',
    p_source_type => ORDS.source_type_collection_item,
    p_source => q'~
      WITH LISTED AS (
        SELECT NVL(SUM(TOTAL_QUANTITY_KG),0) LISTED_KG
          FROM ZWE_FOOD_ITEMS
      ),
      COLLECTED AS (
        SELECT NVL(SUM(CASE WHEN CLAIM_STATUS='COLLECTED'
                            THEN QUANTITY_CLAIMED_KG ELSE 0 END),0) COLLECTED_KG,
               COUNT(CASE WHEN CLAIM_STATUS='COLLECTED' THEN 1 END) COLLECTED_COUNT,
               COUNT(CASE WHEN CLAIM_STATUS='EXPIRED' THEN 1 END) EXPIRED_COUNT
          FROM ZWE_CLAIMS
      ),
      FIRST_CLAIM AS (
        SELECT FOOD_ID,MIN(CLAIMED_AT) FIRST_CLAIMED_AT
          FROM ZWE_CLAIMS
         GROUP BY FOOD_ID
      ),
      RESPONSE AS (
        SELECT PERCENTILE_CONT(0.5) WITHIN GROUP (
                 ORDER BY (CAST(C.FIRST_CLAIMED_AT AS DATE)-CAST(F.CREATED_AT AS DATE))*1440
               ) MEDIAN_RESPONSE_MINUTES
          FROM ZWE_FOOD_ITEMS F
          JOIN FIRST_CLAIM C ON C.FOOD_ID=F.FOOD_ID
      ),
      FACTOR_COVERAGE AS (
        SELECT COUNT(DISTINCT C.CLAIM_ID)-
               COUNT(DISTINCT CASE WHEN I.FACTOR_ID IS NOT NULL
                                    AND I.MEALS_PER_KG IS NOT NULL
                                    AND I.CO2E_KG_PER_KG IS NOT NULL
                                   THEN C.CLAIM_ID END) FACTOR_MISSING_COLLECTIONS,
               COUNT(DISTINCT CASE WHEN I.FACTOR_ID IS NOT NULL
                                    AND I.MEALS_PER_KG IS NOT NULL
                                    AND I.CO2E_KG_PER_KG IS NOT NULL
                                   THEN C.CLAIM_ID END) FACTOR_COVERED_COLLECTIONS
          FROM ZWE_CLAIMS C
          JOIN ZWE_FOOD_ITEMS F ON F.FOOD_ID=C.FOOD_ID
          LEFT JOIN ZWE_IMPACT_FACTORS I
            ON I.FOOD_CATEGORY=F.FOOD_CATEGORY
           AND I.IS_ACTIVE='Y'
           AND TRUNC(CAST(C.COLLECTED_AT AS DATE))>=I.EFFECTIVE_FROM
           AND (I.EFFECTIVE_TO IS NULL
                OR TRUNC(CAST(C.COLLECTED_AT AS DATE))<=I.EFFECTIVE_TO)
         WHERE C.CLAIM_STATUS='COLLECTED'
      )
      SELECT L.LISTED_KG,
             C.COLLECTED_KG,
             CASE WHEN L.LISTED_KG>0
                  THEN ROUND(C.COLLECTED_KG/L.LISTED_KG*100,1) END RECOVERY_RATE_PCT,
             R.MEDIAN_RESPONSE_MINUTES,
             CASE WHEN C.COLLECTED_COUNT+C.EXPIRED_COUNT>0
                  THEN ROUND(C.COLLECTED_COUNT/(C.COLLECTED_COUNT+C.EXPIRED_COUNT)*100,1)
             END PICKUP_RELIABILITY_PCT,
             I.ESTIMATED_MEALS,
             I.CO2E_AVOIDED_KG,
             FC.FACTOR_COVERED_COLLECTIONS,
             FC.FACTOR_MISSING_COLLECTIONS
        FROM LISTED L
        CROSS JOIN COLLECTED C
        CROSS JOIN RESPONSE R
        CROSS JOIN ZWE_IMPACT_TOTALS_V I
        CROSS JOIN FACTOR_COVERAGE FC
    ~'
  );

  ORDS.DEFINE_HANDLER(
    p_module_name => 'zwe',
    p_pattern => 'insights/categories',
    p_method => 'GET',
    p_source_type => ORDS.source_type_collection_feed,
    p_source => q'~
      WITH FIRST_CLAIM AS (
        SELECT FOOD_ID,MIN(CLAIMED_AT) FIRST_CLAIMED_AT
          FROM ZWE_CLAIMS
         GROUP BY FOOD_ID
      ),
      CLAIM_METRICS AS (
        SELECT FOOD_ID,
               SUM(CASE WHEN CLAIM_STATUS='COLLECTED'
                        THEN QUANTITY_CLAIMED_KG ELSE 0 END) COLLECTED_KG,
               COUNT(CASE WHEN CLAIM_STATUS='COLLECTED' THEN 1 END) COLLECTED_COUNT,
               COUNT(CASE WHEN CLAIM_STATUS='EXPIRED' THEN 1 END) EXPIRED_COUNT
          FROM ZWE_CLAIMS
         GROUP BY FOOD_ID
      ),
      CATEGORY_BASE AS (
        SELECT F.FOOD_ID,F.FOOD_CATEGORY,F.TOTAL_QUANTITY_KG,
               NVL(C.COLLECTED_KG,0) COLLECTED_KG,
               NVL(C.COLLECTED_COUNT,0) COLLECTED_COUNT,
               NVL(C.EXPIRED_COUNT,0) EXPIRED_COUNT,
               FC.FIRST_CLAIMED_AT,
               F.CREATED_AT
          FROM ZWE_FOOD_ITEMS F
          LEFT JOIN CLAIM_METRICS C ON C.FOOD_ID=F.FOOD_ID
          LEFT JOIN FIRST_CLAIM FC ON FC.FOOD_ID=F.FOOD_ID
      ),
      PERFORMANCE AS (
        SELECT FOOD_CATEGORY,
               COUNT(*) LISTING_COUNT,
               SUM(TOTAL_QUANTITY_KG) LISTED_KG,
               SUM(COLLECTED_KG) COLLECTED_KG,
               SUM(COLLECTED_COUNT) COLLECTED_COUNT,
               SUM(EXPIRED_COUNT) EXPIRED_COUNT,
               PERCENTILE_CONT(0.5) WITHIN GROUP (
                 ORDER BY CASE WHEN FIRST_CLAIMED_AT IS NOT NULL
                   THEN (CAST(FIRST_CLAIMED_AT AS DATE)-CAST(CREATED_AT AS DATE))*1440 END
               ) MEDIAN_RESPONSE_MINUTES
          FROM CATEGORY_BASE
         GROUP BY FOOD_CATEGORY
      )
      SELECT P.FOOD_CATEGORY,P.LISTING_COUNT,P.LISTED_KG,P.COLLECTED_KG,
             CASE WHEN P.LISTED_KG>0
                  THEN ROUND(P.COLLECTED_KG/P.LISTED_KG*100,1) END RECOVERY_RATE_PCT,
             P.MEDIAN_RESPONSE_MINUTES,
             CASE WHEN P.COLLECTED_COUNT+P.EXPIRED_COUNT>0
                  THEN ROUND(P.COLLECTED_COUNT/(P.COLLECTED_COUNT+P.EXPIRED_COUNT)*100,1)
             END PICKUP_RELIABILITY_PCT,
             I.ESTIMATED_MEALS,I.CO2E_AVOIDED_KG
        FROM PERFORMANCE P
        LEFT JOIN ZWE_IMPACT_V I ON I.FOOD_CATEGORY=P.FOOD_CATEGORY
       ORDER BY P.COLLECTED_KG DESC
    ~'
  );

  ORDS.DEFINE_HANDLER(
    p_module_name => 'zwe',
    p_pattern => 'insights/localities',
    p_method => 'GET',
    p_source_type => ORDS.source_type_collection_feed,
    p_source => q'~
      WITH FOOD_ACTIVITY AS (
        SELECT F.FOOD_ID,F.FOOD_CATEGORY,
               NVL(TRIM(REGEXP_SUBSTR(F.COLLECTION_ADDRESS,'^[^,]+')),'Unknown locality')
                 PICKUP_LOCALITY,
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

  ORDS.DEFINE_HANDLER(
    p_module_name => 'zwe',
    p_pattern => 'insights/at-risk',
    p_method => 'GET',
    p_source_type => ORDS.source_type_collection_feed,
    p_source => q'~
      WITH FIRST_CLAIM AS (
        SELECT FOOD_ID,MIN(CLAIMED_AT) FIRST_CLAIMED_AT
          FROM ZWE_CLAIMS
         GROUP BY FOOD_ID
      ),
      CLOSED_LISTINGS AS (
        SELECT F.FOOD_ID,F.FOOD_CATEGORY,F.TOTAL_QUANTITY_KG,F.CREATED_AT,
               NVL(SUM(CASE WHEN C.CLAIM_STATUS='COLLECTED'
                            THEN C.QUANTITY_CLAIMED_KG ELSE 0 END),0) COLLECTED_KG,
               FC.FIRST_CLAIMED_AT
          FROM ZWE_FOOD_ITEMS F
          LEFT JOIN ZWE_CLAIMS C ON C.FOOD_ID=F.FOOD_ID
          LEFT JOIN FIRST_CLAIM FC ON FC.FOOD_ID=F.FOOD_ID
         WHERE F.LISTING_STATUS<>'CANCELLED'
           AND (F.LISTING_STATUS IN ('FULLY_CLAIMED','EXPIRED')
                OR F.COLLECTION_DEADLINE<=ZWE_NOW)
         GROUP BY F.FOOD_ID,F.FOOD_CATEGORY,F.TOTAL_QUANTITY_KG,F.CREATED_AT,
                  FC.FIRST_CLAIMED_AT
      ),
      CATEGORY_HISTORY AS (
        SELECT FOOD_CATEGORY,COUNT(*) CLOSED_LISTING_COUNT,
               SUM(TOTAL_QUANTITY_KG) OFFERED_KG,SUM(COLLECTED_KG) COLLECTED_KG,
               PERCENTILE_CONT(0.5) WITHIN GROUP (
                 ORDER BY CASE WHEN FIRST_CLAIMED_AT IS NOT NULL
                   THEN (CAST(FIRST_CLAIMED_AT AS DATE)-CAST(CREATED_AT AS DATE))*1440 END
               ) MEDIAN_RESPONSE_MINUTES
          FROM CLOSED_LISTINGS
         GROUP BY FOOD_CATEGORY
      ),
      NETWORK_HISTORY AS (
        SELECT COUNT(*) CLOSED_LISTING_COUNT,
               NVL(SUM(TOTAL_QUANTITY_KG),0) OFFERED_KG,
               NVL(SUM(COLLECTED_KG),0) COLLECTED_KG,
               PERCENTILE_CONT(0.5) WITHIN GROUP (
                 ORDER BY CASE WHEN FIRST_CLAIMED_AT IS NOT NULL
                   THEN (CAST(FIRST_CLAIMED_AT AS DATE)-CAST(CREATED_AT AS DATE))*1440 END
               ) MEDIAN_RESPONSE_MINUTES
          FROM CLOSED_LISTINGS
      ),
      CANDIDATES AS (
        SELECT F.FOOD_ID,F.FOOD_NAME,F.FOOD_CATEGORY,F.REMAINING_QUANTITY_KG,
               F.COLLECTION_ADDRESS,F.COLLECTION_DEADLINE,P.BUSINESS_NAME PROVIDER_NAME,
               (CAST(F.COLLECTION_DEADLINE AS DATE)-CAST(ZWE_NOW AS DATE))*24 HOURS_LEFT,
               CASE WHEN NVL(CH.CLOSED_LISTING_COUNT,0)>=3
                    THEN CH.CLOSED_LISTING_COUNT ELSE NH.CLOSED_LISTING_COUNT END
                 HISTORY_LISTING_COUNT,
               CASE WHEN NVL(CH.CLOSED_LISTING_COUNT,0)>=3 THEN 'CATEGORY'
                    ELSE 'NETWORK' END HISTORY_SCOPE,
               CASE WHEN NVL(CH.CLOSED_LISTING_COUNT,0)>=3
                    THEN CH.COLLECTED_KG/NULLIF(CH.OFFERED_KG,0)
                    ELSE NH.COLLECTED_KG/NULLIF(NH.OFFERED_KG,0) END RECOVERY_RATIO,
               CASE WHEN NVL(CH.CLOSED_LISTING_COUNT,0)>=3
                    THEN CH.MEDIAN_RESPONSE_MINUTES
                    ELSE NH.MEDIAN_RESPONSE_MINUTES END MEDIAN_RESPONSE_MINUTES
          FROM ZWE_FOOD_ITEMS F
          JOIN ZWE_PROVIDERS P ON P.PROVIDER_ID=F.PROVIDER_ID
          LEFT JOIN CATEGORY_HISTORY CH ON CH.FOOD_CATEGORY=F.FOOD_CATEGORY
          CROSS JOIN NETWORK_HISTORY NH
         WHERE F.LISTING_STATUS IN ('AVAILABLE','PARTIALLY_CLAIMED')
           AND F.REMAINING_QUANTITY_KG>0
           AND F.COLLECTION_DEADLINE>ZWE_NOW
           AND P.VERIFICATION_STATUS='VERIFIED'
           AND P.ACCOUNT_STATUS='ACTIVE'
      )
      SELECT FOOD_ID,FOOD_NAME,FOOD_CATEGORY,PROVIDER_NAME,COLLECTION_ADDRESS,
             REMAINING_QUANTITY_KG,HOURS_LEFT,COLLECTION_DEADLINE,
             HISTORY_SCOPE,HISTORY_LISTING_COUNT,MEDIAN_RESPONSE_MINUTES,
             CASE
               WHEN HISTORY_LISTING_COUNT>=3
                AND MEDIAN_RESPONSE_MINUTES IS NOT NULL
                AND RECOVERY_RATIO IS NOT NULL
               THEN ROUND(
                 REMAINING_QUANTITY_KG
                 * (1-LEAST(1,GREATEST(0,RECOVERY_RATIO)))
                 * LEAST(1,MEDIAN_RESPONSE_MINUTES/
                   GREATEST(HOURS_LEFT*60,30)),
                 1
               )
             END ESTIMATED_UNCLAIMED_KG
        FROM CANDIDATES
       ORDER BY ESTIMATED_UNCLAIMED_KG DESC NULLS LAST,HOURS_LEFT ASC
       FETCH FIRST 10 ROWS ONLY
    ~'
  );

  ORDS.DEFINE_HANDLER(
    p_module_name => 'zwe',
    p_pattern => 'insights/factors',
    p_method => 'GET',
    p_source_type => ORDS.source_type_collection_feed,
    p_source => q'~
      SELECT DISTINCT F.FOOD_CATEGORY,I.MEALS_PER_KG,I.CO2E_KG_PER_KG,
             I.SOURCE_NAME,I.SOURCE_URL,I.SOURCE_PUBLICATION_YEAR
        FROM ZWE_CLAIMS C
        JOIN ZWE_FOOD_ITEMS F ON F.FOOD_ID=C.FOOD_ID
        JOIN ZWE_IMPACT_FACTORS I
          ON I.FOOD_CATEGORY=F.FOOD_CATEGORY
         AND I.IS_ACTIVE='Y'
         AND TRUNC(CAST(C.COLLECTED_AT AS DATE))>=I.EFFECTIVE_FROM
         AND (I.EFFECTIVE_TO IS NULL
              OR TRUNC(CAST(C.COLLECTED_AT AS DATE))<=I.EFFECTIVE_TO)
       WHERE C.CLAIM_STATUS='COLLECTED'
       ORDER BY F.FOOD_CATEGORY,I.SOURCE_NAME
    ~'
  );
END;
/
COMMIT;


-- === V10 self-service profiles and CO2e timeline ===

-- Authenticated self-service profile read/update endpoints.
-- Adds a sourced daily CO2e timeline for the Impact dashboard.
-- Run after patch_ords_admin_body_auth_v5.sql, patch_ords_profile_photo_v8_1.sql,
-- and the v9 insights section included above in this consolidated V10 file.
-- Profile IDs are resolved from the signed body token; clients cannot choose an account ID.

SET DEFINE OFF
WHENEVER SQLERROR EXIT SQL.SQLCODE ROLLBACK

BEGIN
  ORDS.DEFINE_TEMPLATE(
    p_module_name => 'zwe',
    p_pattern => 'profile/me/read',
    p_comments => 'Read the authenticated provider or receiver profile'
  );
  ORDS.DEFINE_TEMPLATE(
    p_module_name => 'zwe',
    p_pattern => 'profile/me/update',
    p_comments => 'Update the authenticated provider or receiver profile'
  );
  ORDS.DEFINE_TEMPLATE(
    p_module_name => 'zwe',
    p_pattern => 'insights/climate/timeline',
    p_comments => 'Daily estimated CO2e avoided from confirmed pickups and sourced factors'
  );

  ORDS.DEFINE_HANDLER(
    p_module_name => 'zwe',
    p_pattern => 'profile/me/read',
    p_method => 'POST',
    p_source_type => ORDS.source_type_plsql,
    p_mimes_allowed => 'application/json',
    p_source => q'~
DECLARE
  L_ROLE VARCHAR2(20);
  L_PROVIDER_ID NUMBER;
  L_RECEIVER_ID NUMBER;
  L_NAME VARCHAR2(200);
  L_CONTACT_NAME VARCHAR2(150);
  L_PHONE VARCHAR2(30);
  L_ADDRESS VARCHAR2(500);
  L_LATITUDE NUMBER(9,6);
  L_LONGITUDE NUMBER(9,6);
  L_PROFILE_IMAGE_URL VARCHAR2(1000);
  L_ERROR_CODE NUMBER;
  L_STATUS NUMBER;
  L_MESSAGE VARCHAR2(200);
  L_BODY CLOB;

  PROCEDURE SEND_JSON(P_STATUS NUMBER) IS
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
    SEND_JSON(P_STATUS);
  END;
BEGIN
  ZWE_RESOLVE_AUTH_ACCOUNT(
    ZWE_ORDS_AUTH_SUBJECT_FROM_BODY(:body_text),
    L_ROLE,
    L_PROVIDER_ID,
    L_RECEIVER_ID
  );

  IF L_ROLE = 'PROVIDER' AND L_PROVIDER_ID IS NOT NULL THEN
    SELECT BUSINESS_NAME, CONTACT_NAME, PHONE, BUSINESS_ADDRESS,
           LATITUDE, LONGITUDE, PROFILE_IMAGE_URL
      INTO L_NAME, L_CONTACT_NAME, L_PHONE, L_ADDRESS,
           L_LATITUDE, L_LONGITUDE, L_PROFILE_IMAGE_URL
      FROM ZWE_PROVIDERS
     WHERE PROVIDER_ID = L_PROVIDER_ID
       AND ACCOUNT_STATUS = 'ACTIVE';
  ELSIF L_ROLE = 'RECEIVER' AND L_RECEIVER_ID IS NOT NULL THEN
    SELECT DISPLAY_NAME, CONTACT_NAME, PHONE, ADDRESS,
           LATITUDE, LONGITUDE, PROFILE_IMAGE_URL
      INTO L_NAME, L_CONTACT_NAME, L_PHONE, L_ADDRESS,
           L_LATITUDE, L_LONGITUDE, L_PROFILE_IMAGE_URL
      FROM ZWE_RECEIVERS
     WHERE RECEIVER_ID = L_RECEIVER_ID
       AND ACCOUNT_STATUS = 'ACTIVE';
  ELSE
    RAISE_APPLICATION_ERROR(-20981, 'Profile not found.');
  END IF;

  APEX_JSON.INITIALIZE_CLOB_OUTPUT;
  APEX_JSON.OPEN_OBJECT;
  APEX_JSON.WRITE('role', CASE WHEN L_ROLE = 'RECEIVER' THEN 'CLIENT' ELSE L_ROLE END);
  APEX_JSON.WRITE('name', L_NAME, TRUE);
  APEX_JSON.WRITE('contact_name', L_CONTACT_NAME, TRUE);
  APEX_JSON.WRITE('phone', L_PHONE, TRUE);
  APEX_JSON.WRITE('address', L_ADDRESS, TRUE);
  APEX_JSON.WRITE('latitude', L_LATITUDE, TRUE);
  APEX_JSON.WRITE('longitude', L_LONGITUDE, TRUE);
  APEX_JSON.WRITE('profile_image_url', L_PROFILE_IMAGE_URL, TRUE);
  APEX_JSON.CLOSE_OBJECT;
  L_BODY := APEX_JSON.GET_CLOB_OUTPUT;
  SEND_JSON(200);
EXCEPTION
  WHEN OTHERS THEN
    L_ERROR_CODE := SQLCODE;
    L_STATUS := CASE
                  WHEN L_ERROR_CODE BETWEEN -20993 AND -20990 THEN 401
                  WHEN L_ERROR_CODE = -20001 THEN 403
                  WHEN L_ERROR_CODE = -20981 THEN 404
                  ELSE 500
                END;
    L_MESSAGE := CASE L_ERROR_CODE
                   WHEN -20990 THEN 'Oracle did not receive a sign-in token. Sign in again and retry.'
                   WHEN -20991 THEN 'Oracle received a malformed sign-in token. Sign in again and retry.'
                   WHEN -20992 THEN 'Oracle rejected the token signature. Confirm sign-in and API use the same Oracle endpoint.'
                   WHEN -20993 THEN 'Your sign-in session expired. Sign in again.'
                   WHEN -20001 THEN 'This sign-in is not linked to an active Zero Waste Exchange account.'
                   WHEN -20981 THEN 'Could not find an active profile.'
                   ELSE 'Could not load your profile. Please try again.'
                 END;
    SEND_ERROR(L_STATUS, L_MESSAGE);
END;
~'
  );

  ORDS.DEFINE_HANDLER(
    p_module_name => 'zwe',
    p_pattern => 'profile/me/update',
    p_method => 'POST',
    p_source_type => ORDS.source_type_plsql,
    p_mimes_allowed => 'application/json',
    p_source => q'~
DECLARE
  J JSON_OBJECT_T;
  L_ROLE VARCHAR2(20);
  L_PROVIDER_ID NUMBER;
  L_RECEIVER_ID NUMBER;
  L_NAME VARCHAR2(4000);
  L_CONTACT_NAME VARCHAR2(4000);
  L_PHONE VARCHAR2(4000);
  L_ADDRESS VARCHAR2(4000);
  L_LATITUDE NUMBER;
  L_LONGITUDE NUMBER;
  L_PROFILE_IMAGE_URL VARCHAR2(1000);
  L_ERROR_CODE NUMBER;
  L_STATUS NUMBER;
  L_MESSAGE VARCHAR2(200);
  L_BODY CLOB;

  PROCEDURE SEND_JSON(P_STATUS NUMBER) IS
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
    SEND_JSON(P_STATUS);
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

  L_NAME := TRIM(J.GET_STRING('name'));
  L_CONTACT_NAME := TRIM(J.GET_STRING('contact_name'));
  L_PHONE := TRIM(J.GET_STRING('phone'));
  L_ADDRESS := TRIM(J.GET_STRING('address'));
  L_LATITUDE := J.GET_NUMBER('latitude');
  L_LONGITUDE := J.GET_NUMBER('longitude');

  IF L_NAME IS NULL OR LENGTH(L_NAME) > 200
     OR L_ADDRESS IS NULL OR LENGTH(L_ADDRESS) > 500
     OR LENGTH(L_CONTACT_NAME) > 150 OR LENGTH(L_PHONE) > 30
     OR (L_LATITUDE IS NULL AND L_LONGITUDE IS NOT NULL)
     OR (L_LATITUDE IS NOT NULL AND L_LONGITUDE IS NULL)
     OR (L_LATITUDE IS NOT NULL AND L_LATITUDE NOT BETWEEN -90 AND 90)
     OR (L_LONGITUDE IS NOT NULL AND L_LONGITUDE NOT BETWEEN -180 AND 180) THEN
    RAISE_APPLICATION_ERROR(-20980, 'Profile details are invalid.');
  END IF;

  IF L_ROLE = 'PROVIDER' AND L_PROVIDER_ID IS NOT NULL THEN
    IF L_CONTACT_NAME IS NULL THEN
      RAISE_APPLICATION_ERROR(-20980, 'A provider contact name is required.');
    END IF;
    UPDATE ZWE_PROVIDERS
       SET BUSINESS_NAME = L_NAME,
           CONTACT_NAME = L_CONTACT_NAME,
           PHONE = NULLIF(L_PHONE, ''),
           BUSINESS_ADDRESS = L_ADDRESS,
           LATITUDE = L_LATITUDE,
           LONGITUDE = L_LONGITUDE,
           UPDATED_AT = SYSTIMESTAMP
     WHERE PROVIDER_ID = L_PROVIDER_ID
       AND ACCOUNT_STATUS = 'ACTIVE';
    IF SQL%ROWCOUNT = 0 THEN
      RAISE_APPLICATION_ERROR(-20981, 'Profile not found.');
    END IF;
    SELECT PROFILE_IMAGE_URL INTO L_PROFILE_IMAGE_URL
      FROM ZWE_PROVIDERS WHERE PROVIDER_ID = L_PROVIDER_ID;
  ELSIF L_ROLE = 'RECEIVER' AND L_RECEIVER_ID IS NOT NULL THEN
    UPDATE ZWE_RECEIVERS
       SET DISPLAY_NAME = L_NAME,
           CONTACT_NAME = NULLIF(L_CONTACT_NAME, ''),
           PHONE = NULLIF(L_PHONE, ''),
           ADDRESS = L_ADDRESS,
           LATITUDE = L_LATITUDE,
           LONGITUDE = L_LONGITUDE,
           UPDATED_AT = SYSTIMESTAMP
     WHERE RECEIVER_ID = L_RECEIVER_ID
       AND ACCOUNT_STATUS = 'ACTIVE';
    IF SQL%ROWCOUNT = 0 THEN
      RAISE_APPLICATION_ERROR(-20981, 'Profile not found.');
    END IF;
    SELECT PROFILE_IMAGE_URL INTO L_PROFILE_IMAGE_URL
      FROM ZWE_RECEIVERS WHERE RECEIVER_ID = L_RECEIVER_ID;
  ELSE
    RAISE_APPLICATION_ERROR(-20981, 'Profile not found.');
  END IF;

  COMMIT;
  APEX_JSON.INITIALIZE_CLOB_OUTPUT;
  APEX_JSON.OPEN_OBJECT;
  APEX_JSON.WRITE('role', CASE WHEN L_ROLE = 'RECEIVER' THEN 'CLIENT' ELSE L_ROLE END);
  APEX_JSON.WRITE('name', L_NAME, TRUE);
  APEX_JSON.WRITE('contact_name', NULLIF(L_CONTACT_NAME, ''), TRUE);
  APEX_JSON.WRITE('phone', NULLIF(L_PHONE, ''), TRUE);
  APEX_JSON.WRITE('address', L_ADDRESS, TRUE);
  APEX_JSON.WRITE('latitude', L_LATITUDE, TRUE);
  APEX_JSON.WRITE('longitude', L_LONGITUDE, TRUE);
  APEX_JSON.WRITE('profile_image_url', L_PROFILE_IMAGE_URL, TRUE);
  APEX_JSON.CLOSE_OBJECT;
  L_BODY := APEX_JSON.GET_CLOB_OUTPUT;
  SEND_JSON(200);
EXCEPTION
  WHEN OTHERS THEN
    L_ERROR_CODE := SQLCODE;
    L_STATUS := CASE
                  WHEN L_ERROR_CODE BETWEEN -20993 AND -20990 THEN 401
                  WHEN L_ERROR_CODE = -20001 THEN 403
                  WHEN L_ERROR_CODE = -20981 THEN 404
                  WHEN L_ERROR_CODE = -20980 THEN 400
                  ELSE 500
                END;
    L_MESSAGE := CASE L_ERROR_CODE
                   WHEN -20990 THEN 'Oracle did not receive a sign-in token. Sign in again and retry.'
                   WHEN -20991 THEN 'Oracle received a malformed sign-in token. Sign in again and retry.'
                   WHEN -20992 THEN 'Oracle rejected the token signature. Confirm sign-in and API use the same Oracle endpoint.'
                   WHEN -20993 THEN 'Your sign-in session expired. Sign in again.'
                   WHEN -20001 THEN 'This sign-in is not linked to an active Zero Waste Exchange account.'
                   WHEN -20981 THEN 'Could not find an active profile to update.'
                   WHEN -20980 THEN 'Check the name, contact, phone, and location fields.'
                   ELSE 'Could not save your profile. Please try again.'
                 END;
    ROLLBACK;
    SEND_ERROR(L_STATUS, L_MESSAGE);
END;
~'
  );

  ORDS.DEFINE_HANDLER(
    p_module_name => 'zwe',
    p_pattern => 'insights/climate/timeline',
    p_method => 'GET',
    p_source_type => ORDS.source_type_collection_feed,
    p_source => q'~
      WITH MATCHED_COLLECTIONS AS (
        SELECT C.CLAIM_ID,
               TRUNC(CAST(C.COLLECTED_AT AS DATE)) COLLECTION_DATE,
               C.QUANTITY_CLAIMED_KG,
               I.CO2E_KG_PER_KG,
               ROW_NUMBER() OVER (
                 PARTITION BY C.CLAIM_ID
                 ORDER BY I.EFFECTIVE_FROM DESC NULLS LAST, I.FACTOR_ID DESC NULLS LAST
               ) FACTOR_RANK
          FROM ZWE_CLAIMS C
          JOIN ZWE_FOOD_ITEMS F ON F.FOOD_ID = C.FOOD_ID
          LEFT JOIN ZWE_IMPACT_FACTORS I
            ON I.FOOD_CATEGORY = F.FOOD_CATEGORY
           AND I.IS_ACTIVE = 'Y'
           AND TRUNC(CAST(C.COLLECTED_AT AS DATE)) >= I.EFFECTIVE_FROM
           AND (I.EFFECTIVE_TO IS NULL
                OR TRUNC(CAST(C.COLLECTED_AT AS DATE)) <= I.EFFECTIVE_TO)
         WHERE C.CLAIM_STATUS = 'COLLECTED'
           AND C.COLLECTED_AT IS NOT NULL
      ),
      DAILY_COLLECTIONS AS (
        SELECT COLLECTION_DATE,
               SUM(CASE WHEN CO2E_KG_PER_KG IS NOT NULL
                        THEN QUANTITY_CLAIMED_KG * CO2E_KG_PER_KG
                        ELSE 0 END) DAILY_CO2E_KG,
               COUNT(*) CONFIRMED_COLLECTIONS,
               COUNT(CASE WHEN CO2E_KG_PER_KG IS NOT NULL THEN 1 END)
                 COVERED_COLLECTIONS
          FROM MATCHED_COLLECTIONS
         WHERE FACTOR_RANK = 1
         GROUP BY COLLECTION_DATE
      ),
      DATE_BOUNDS AS (
        SELECT MIN(COLLECTION_DATE) FIRST_DATE
          FROM DAILY_COLLECTIONS
      ),
      CALENDAR AS (
        SELECT B.FIRST_DATE + LEVEL - 1 DATE_KEY
          FROM DATE_BOUNDS B
         START WITH B.FIRST_DATE IS NOT NULL
       CONNECT BY LEVEL <= TRUNC(CAST(ZWE_NOW AS DATE)) - B.FIRST_DATE + 1
      ),
      DAILY AS (
        SELECT C.DATE_KEY,
               NVL(D.DAILY_CO2E_KG, 0) DAILY_CO2E_KG,
               NVL(D.CONFIRMED_COLLECTIONS, 0) CONFIRMED_COLLECTIONS,
               NVL(D.COVERED_COLLECTIONS, 0) COVERED_COLLECTIONS
          FROM CALENDAR C
          LEFT JOIN DAILY_COLLECTIONS D ON D.COLLECTION_DATE = C.DATE_KEY
      )
      SELECT TO_CHAR(DATE_KEY, 'YYYY-MM-DD') DATE_KEY,
             ROUND(DAILY_CO2E_KG, 3) DAILY_CO2E_KG,
             ROUND(SUM(DAILY_CO2E_KG) OVER (ORDER BY DATE_KEY), 3) CUMULATIVE_CO2E_KG,
             CONFIRMED_COLLECTIONS,
             COVERED_COLLECTIONS,
             CONFIRMED_COLLECTIONS - COVERED_COLLECTIONS MISSING_FACTOR_COLLECTIONS
        FROM DAILY
       ORDER BY DATE_KEY
    ~'
  );
END;
/

COMMIT;


-- === Receiver claim history (body-token POST; existing GET is unchanged) ===

SET DEFINE OFF
WHENEVER SQLERROR EXIT SQL.SQLCODE ROLLBACK

BEGIN
  ORDS.DEFINE_TEMPLATE(
    p_module_name => 'zwe',
    p_pattern => 'receiver/me/claims',
    p_comments => 'Read the authenticated receiver claim history using a body token'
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
  L_ERROR_CODE NUMBER;
  L_BODY CLOB;
  L_COUNT PLS_INTEGER := 0;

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

  IF L_ROLE <> 'RECEIVER' OR L_RECEIVER_ID IS NULL THEN
    SEND_ERROR(403, 'Sign in with a receiver account to view claims.');
    RETURN;
  END IF;

  APEX_JSON.INITIALIZE_CLOB_OUTPUT;
  APEX_JSON.OPEN_OBJECT;
  APEX_JSON.OPEN_ARRAY('items');
  FOR R IN (
    SELECT C.CLAIM_ID,
           C.FOOD_ID,
           F.FOOD_NAME,
           F.FOOD_IMAGE_URL,
           P.BUSINESS_NAME PROVIDER_NAME,
           F.COLLECTION_ADDRESS,
           C.QUANTITY_CLAIMED_KG,
           C.UNIT_PRICE,
           C.TOTAL_PRICE,
           C.CURRENCY_CODE,
           C.CLAIM_STATUS,
           C.CLAIMED_AT,
           C.COLLECTION_DEADLINE,
           C.COLLECTED_AT,
           CASE WHEN C.CLAIM_STATUS = 'RESERVED' THEN C.PICKUP_CODE END PICKUP_CODE,
           PY.PAYMENT_STATUS
      FROM ZWE_CLAIMS C
      JOIN ZWE_FOOD_ITEMS F ON F.FOOD_ID = C.FOOD_ID
      JOIN ZWE_PROVIDERS P ON P.PROVIDER_ID = F.PROVIDER_ID
      LEFT JOIN ZWE_PAYMENTS PY ON PY.CLAIM_ID = C.CLAIM_ID
     WHERE C.RECEIVER_ID = L_RECEIVER_ID
     ORDER BY C.CLAIMED_AT DESC
  ) LOOP
    L_COUNT := L_COUNT + 1;
    APEX_JSON.OPEN_OBJECT;
    APEX_JSON.WRITE('claim_id', R.CLAIM_ID);
    APEX_JSON.WRITE('food_id', R.FOOD_ID);
    APEX_JSON.WRITE('food_name', R.FOOD_NAME, TRUE);
    APEX_JSON.WRITE('food_image_url', R.FOOD_IMAGE_URL, TRUE);
    APEX_JSON.WRITE('provider_name', R.PROVIDER_NAME, TRUE);
    APEX_JSON.WRITE('collection_address', R.COLLECTION_ADDRESS, TRUE);
    APEX_JSON.WRITE('quantity_claimed_kg', R.QUANTITY_CLAIMED_KG);
    APEX_JSON.WRITE('unit_price', R.UNIT_PRICE, TRUE);
    APEX_JSON.WRITE('total_price', R.TOTAL_PRICE, TRUE);
    APEX_JSON.WRITE('currency_code', R.CURRENCY_CODE, TRUE);
    APEX_JSON.WRITE('claim_status', R.CLAIM_STATUS);
    APEX_JSON.WRITE('claimed_at', R.CLAIMED_AT);
    APEX_JSON.WRITE('collection_deadline', R.COLLECTION_DEADLINE, TRUE);
    APEX_JSON.WRITE('collected_at', R.COLLECTED_AT, TRUE);
    APEX_JSON.WRITE('pickup_code', R.PICKUP_CODE, TRUE);
    APEX_JSON.WRITE('payment_status', R.PAYMENT_STATUS, TRUE);
    APEX_JSON.CLOSE_OBJECT;
  END LOOP;
  APEX_JSON.CLOSE_ARRAY;
  APEX_JSON.WRITE('hasMore', FALSE);
  APEX_JSON.WRITE('limit', L_COUNT);
  APEX_JSON.WRITE('offset', 0);
  APEX_JSON.WRITE('count', L_COUNT);
  APEX_JSON.CLOSE_OBJECT;
  L_BODY := APEX_JSON.GET_CLOB_OUTPUT;
  SEND_BODY(200);
EXCEPTION
  WHEN OTHERS THEN
    L_ERROR_CODE := SQLCODE;
    IF L_ERROR_CODE BETWEEN -20993 AND -20990 THEN
      SEND_ERROR(401, 'Your sign-in token is missing, invalid, or expired. Sign in again.');
    ELSIF L_ERROR_CODE = -20001 THEN
      SEND_ERROR(403, 'This sign-in is not linked to an active Zero Waste Exchange account.');
    ELSIF L_ERROR_CODE = -20803 THEN
      SEND_ERROR(403, 'Sign in with a receiver account to view claims.');
    ELSE
      SEND_ERROR(500, 'Oracle could not load your saved claims.');
    END IF;
END;
~'
  );
END;
/

COMMIT;
