-- Re-registers profile photo upload with single-parse body-token auth and
-- explicit error responses. Run as WKSP_ZEROWASTEEXCHANGE after the V5
-- body-token helper and V6 ZWE_DEMO_MEDIA table are installed.
-- Upload this new filename; do not replace or rerun V8.1 or any older patch.

SET DEFINE OFF
WHENEVER SQLERROR EXIT SQL.SQLCODE ROLLBACK

BEGIN
  ORDS.DEFINE_TEMPLATE(
    p_module_name => 'zwe',
    p_pattern => 'profile/photo',
    p_comments => 'Upload a profile photo for the authenticated provider or receiver'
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
  L_ERROR_CODE NUMBER;

  PROCEDURE SEND_JSON(P_STATUS NUMBER,P_BODY VARCHAR2) IS
  BEGIN
    :status_code := P_STATUS;
    OWA_UTIL.MIME_HEADER('application/json',FALSE);
    OWA_UTIL.HTTP_HEADER_CLOSE;
    HTP.P(P_BODY);
  END;
BEGIN
  BEGIN
    J := JSON_OBJECT_T.PARSE(:body_text);
  EXCEPTION
    WHEN OTHERS THEN
      SEND_JSON(400,'{"success":false,"message":"Request body must be valid JSON."}');
      RETURN;
  END;

  IF J IS NULL OR NOT J.HAS('token') OR J.GET_STRING('token') IS NULL THEN
    SEND_JSON(401,'{"success":false,"message":"Your sign-in token is missing or expired. Sign in again."}');
    RETURN;
  END IF;

  ZWE_RESOLVE_AUTH_ACCOUNT(
    ZWE_ORDS_AUTH_SUBJECT_FROM_TOKEN(J.GET_STRING('token')),
    L_ROLE,
    L_PROVIDER_ID,
    L_RECEIVER_ID
  );
  IF L_ROLE IS NULL OR L_ROLE NOT IN ('PROVIDER','RECEIVER')
     OR (L_ROLE='PROVIDER' AND L_PROVIDER_ID IS NULL)
     OR (L_ROLE='RECEIVER' AND L_RECEIVER_ID IS NULL) THEN
    SEND_JSON(403,'{"success":false,"message":"Provider or client access required."}');
    RETURN;
  END IF;

  L_PROFILE_IMAGE_BASE64 := J.GET_CLOB('profileImageBase64');
  L_PROFILE_IMAGE_TYPE := LOWER(TRIM(J.GET_STRING('profileImageContentType')));
  IF L_PROFILE_IMAGE_BASE64 IS NULL
     OR L_PROFILE_IMAGE_TYPE <> 'image/jpeg'
     OR DBMS_LOB.GETLENGTH(L_PROFILE_IMAGE_BASE64) < 4
     OR DBMS_LOB.GETLENGTH(L_PROFILE_IMAGE_BASE64) > 1300000
     OR MOD(DBMS_LOB.GETLENGTH(L_PROFILE_IMAGE_BASE64),4) <> 0 THEN
    RAISE_APPLICATION_ERROR(-20753,'Upload a valid JPEG photo smaller than 900 KB.');
  END IF;

  L_IMAGE_KEY := 'profile-upload-' || LOWER(RAWTOHEX(SYS_GUID()));
  INSERT INTO ZWE_DEMO_MEDIA(IMAGE_KEY,CONTENT_TYPE,IMAGE_DATA)
  VALUES(L_IMAGE_KEY,'image/jpeg',EMPTY_BLOB())
  RETURNING IMAGE_DATA INTO L_IMAGE_DATA;

  L_IMAGE_LENGTH := DBMS_LOB.GETLENGTH(L_PROFILE_IMAGE_BASE64);
  WHILE L_IMAGE_OFFSET <= L_IMAGE_LENGTH LOOP
    L_IMAGE_CHUNK := DBMS_LOB.SUBSTR(L_PROFILE_IMAGE_BASE64,32764,L_IMAGE_OFFSET);
    IF L_IMAGE_CHUNK IS NULL
       OR NOT REGEXP_LIKE(L_IMAGE_CHUNK,'^[A-Za-z0-9+/]*={0,2}$')
       OR (
         L_IMAGE_OFFSET + LENGTH(L_IMAGE_CHUNK) - 1 < L_IMAGE_LENGTH
         AND INSTR(L_IMAGE_CHUNK,'=') > 0
       ) THEN
      RAISE_APPLICATION_ERROR(-20753,'Invalid profile photo encoding.');
    END IF;
    BEGIN
      L_IMAGE_RAW := UTL_ENCODE.BASE64_DECODE(UTL_RAW.CAST_TO_RAW(L_IMAGE_CHUNK));
    EXCEPTION
      WHEN OTHERS THEN
        RAISE_APPLICATION_ERROR(-20753,'Invalid profile photo encoding.');
    END;
    DBMS_LOB.WRITEAPPEND(L_IMAGE_DATA,UTL_RAW.LENGTH(L_IMAGE_RAW),L_IMAGE_RAW);
    L_IMAGE_OFFSET := L_IMAGE_OFFSET + LENGTH(L_IMAGE_CHUNK);
  END LOOP;

  IF DBMS_LOB.GETLENGTH(L_IMAGE_DATA) > 921600
     OR DBMS_LOB.SUBSTR(L_IMAGE_DATA,3,1) <> HEXTORAW('FFD8FF') THEN
    RAISE_APPLICATION_ERROR(-20753,'Invalid JPEG profile photo.');
  END IF;

  L_IMAGE_URL := '/api/oracle-media/' || L_IMAGE_KEY;
  IF L_ROLE='PROVIDER' THEN
    UPDATE ZWE_PROVIDERS
       SET PROFILE_IMAGE_URL=L_IMAGE_URL,UPDATED_AT=SYSTIMESTAMP
     WHERE PROVIDER_ID=L_PROVIDER_ID;
  ELSE
    UPDATE ZWE_RECEIVERS
       SET PROFILE_IMAGE_URL=L_IMAGE_URL,UPDATED_AT=SYSTIMESTAMP
     WHERE RECEIVER_ID=L_RECEIVER_ID;
  END IF;

  IF SQL%ROWCOUNT=0 THEN
    ROLLBACK;
    SEND_JSON(404,'{"success":false,"message":"Account profile not found."}');
    RETURN;
  END IF;
  COMMIT;
  SEND_JSON(200,JSON_OBJECT(
    'success' VALUE TRUE,
    'profileImageUrl' VALUE L_IMAGE_URL
  ));
EXCEPTION
  WHEN OTHERS THEN
    L_ERROR_CODE := SQLCODE;
    ROLLBACK;
    IF L_ERROR_CODE=-20753 THEN
      SEND_JSON(400,'{"success":false,"message":"Upload a valid JPEG photo smaller than 900 KB."}');
    ELSIF L_ERROR_CODE BETWEEN -20993 AND -20990 THEN
      SEND_JSON(401,'{"success":false,"message":"Your sign-in session is invalid or expired. Sign in again."}');
    ELSIF L_ERROR_CODE IN (-20001,-20803,-20804) THEN
      SEND_JSON(403,'{"success":false,"message":"Provider or client access required."}');
    ELSE
      SEND_JSON(500,'{"success":false,"message":"Oracle could not save the profile photo (ORA-'
        || TO_CHAR(ABS(L_ERROR_CODE),'FM00000')
        || '). Check that V6 media storage is installed and retry."}');
    END IF;
END;
~'
  );
  COMMIT;
END;
/
