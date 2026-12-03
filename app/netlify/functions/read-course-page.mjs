var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __require = /* @__PURE__ */ ((x) => typeof require !== "undefined" ? require : typeof Proxy !== "undefined" ? new Proxy(x, {
  get: (a, b) => (typeof require !== "undefined" ? require : a)[b]
}) : x)(function(x) {
  if (typeof require !== "undefined") return require.apply(this, arguments);
  throw Error('Dynamic require of "' + x + '" is not supported');
});
var __commonJS = (cb, mod) => function __require2() {
  return mod || (0, cb[__getOwnPropNames(cb)[0]])((mod = { exports: {} }).exports, mod), mod.exports;
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));

// ../../app/node_modules/firebase-admin/lib/utils/deep-copy.js
var require_deep_copy = __commonJS({
  "../../app/node_modules/firebase-admin/lib/utils/deep-copy.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.deepExtend = exports.deepCopy = void 0;
    function deepCopy(value) {
      return deepExtend(void 0, value);
    }
    exports.deepCopy = deepCopy;
    function deepExtend(target, source) {
      if (!(source instanceof Object)) {
        return source;
      }
      switch (source.constructor) {
        case Date: {
          const dateValue = source;
          return new Date(dateValue.getTime());
        }
        case Object:
          if (target === void 0) {
            target = {};
          }
          break;
        case Array:
          target = [];
          break;
        default:
          return source;
      }
      for (const prop in source) {
        if (!Object.prototype.hasOwnProperty.call(source, prop)) {
          continue;
        }
        target[prop] = deepExtend(target[prop], source[prop]);
      }
      return target;
    }
    exports.deepExtend = deepExtend;
  }
});

// ../../app/node_modules/firebase-admin/lib/utils/error.js
var require_error = __commonJS({
  "../../app/node_modules/firebase-admin/lib/utils/error.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.InstanceIdClientErrorCode = exports.InstallationsClientErrorCode = exports.MessagingClientErrorCode = exports.AuthClientErrorCode = exports.AppErrorCodes = exports.FirebaseProjectManagementError = exports.FirebaseMessagingError = exports.FirebaseInstallationsError = exports.FirebaseInstanceIdError = exports.FirebaseFirestoreError = exports.FirebaseDatabaseError = exports.FirebaseAuthError = exports.FirebaseAppError = exports.PrefixedFirebaseError = exports.FirebaseError = void 0;
    var deep_copy_1 = require_deep_copy();
    var FirebaseError = class _FirebaseError extends Error {
      /**
       * @param errorInfo - The error information (code and message).
       * @constructor
       * @internal
       */
      constructor(errorInfo) {
        super(errorInfo.message);
        this.errorInfo = errorInfo;
        this.__proto__ = _FirebaseError.prototype;
      }
      /** @returns The error code. */
      get code() {
        return this.errorInfo?.code;
      }
      /** @returns The error message. */
      get message() {
        return this.errorInfo?.message;
      }
      /** @returns The object representation of the error. */
      toJSON() {
        return {
          code: this.code,
          message: this.message
        };
      }
    };
    exports.FirebaseError = FirebaseError;
    var PrefixedFirebaseError = class _PrefixedFirebaseError extends FirebaseError {
      /**
       * @param codePrefix - The prefix to apply to the error code.
       * @param code - The error code.
       * @param message - The error message.
       * @constructor
       * @internal
       */
      constructor(codePrefix, code, message) {
        super({
          code: `${codePrefix}/${code}`,
          message
        });
        this.codePrefix = codePrefix;
        this.__proto__ = _PrefixedFirebaseError.prototype;
      }
      /**
       * Allows the error type to be checked without needing to know implementation details
       * of the code prefixing.
       *
       * @param code - The non-prefixed error code to test against.
       * @returns True if the code matches, false otherwise.
       */
      hasCode(code) {
        return `${this.codePrefix}/${code}` === this.code;
      }
    };
    exports.PrefixedFirebaseError = PrefixedFirebaseError;
    var FirebaseAppError = class _FirebaseAppError extends PrefixedFirebaseError {
      /**
       * @param code - The error code.
       * @param message - The error message.
       * @constructor
       * @internal
       */
      constructor(code, message) {
        super("app", code, message);
        this.__proto__ = _FirebaseAppError.prototype;
      }
    };
    exports.FirebaseAppError = FirebaseAppError;
    var FirebaseAuthError = class _FirebaseAuthError extends PrefixedFirebaseError {
      /**
       * Creates the developer-facing error corresponding to the backend error code.
       *
       * @param serverErrorCode - The server error code.
       * @param [message] The error message. The default message is used
       *     if not provided.
       * @param [rawServerResponse] The error's raw server response.
       * @returns The corresponding developer-facing error.
       * @internal
       */
      static fromServerError(serverErrorCode, message, rawServerResponse) {
        const colonSeparator = (serverErrorCode || "").indexOf(":");
        let customMessage = null;
        if (colonSeparator !== -1) {
          customMessage = serverErrorCode.substring(colonSeparator + 1).trim();
          serverErrorCode = serverErrorCode.substring(0, colonSeparator).trim();
        }
        const clientCodeKey = AUTH_SERVER_TO_CLIENT_CODE[serverErrorCode] || "INTERNAL_ERROR";
        const error = (0, deep_copy_1.deepCopy)(AuthClientErrorCode[clientCodeKey]);
        error.message = customMessage || message || error.message;
        if (clientCodeKey === "INTERNAL_ERROR" && typeof rawServerResponse !== "undefined") {
          try {
            error.message += ` Raw server response: "${JSON.stringify(rawServerResponse)}"`;
          } catch (e) {
          }
        }
        return new _FirebaseAuthError(error);
      }
      /**
       * @param info - The error code info.
       * @param message - The error message. This will override the default message if provided.
       * @constructor
       * @internal
       */
      constructor(info, message) {
        super("auth", info.code, message || info.message);
        this.__proto__ = _FirebaseAuthError.prototype;
      }
    };
    exports.FirebaseAuthError = FirebaseAuthError;
    var FirebaseDatabaseError = class extends FirebaseError {
      /**
       * @param info - The error code info.
       * @param message - The error message. This will override the default
       *     message if provided.
       * @constructor
       * @internal
       */
      constructor(info, message) {
        super({ code: "database/" + info.code, message: message || info.message });
      }
    };
    exports.FirebaseDatabaseError = FirebaseDatabaseError;
    var FirebaseFirestoreError = class extends FirebaseError {
      /**
       * @param info - The error code info.
       * @param message - The error message. This will override the default
       *     message if provided.
       * @constructor
       * @internal
       */
      constructor(info, message) {
        super({ code: "firestore/" + info.code, message: message || info.message });
      }
    };
    exports.FirebaseFirestoreError = FirebaseFirestoreError;
    var FirebaseInstanceIdError = class _FirebaseInstanceIdError extends FirebaseError {
      /**
       *
       * @param info - The error code info.
       * @param message - The error message. This will override the default
       *     message if provided.
       * @constructor
       * @internal
       */
      constructor(info, message) {
        super({ code: "instance-id/" + info.code, message: message || info.message });
        this.__proto__ = _FirebaseInstanceIdError.prototype;
      }
    };
    exports.FirebaseInstanceIdError = FirebaseInstanceIdError;
    var FirebaseInstallationsError = class _FirebaseInstallationsError extends FirebaseError {
      /**
       *
       * @param info - The error code info.
       * @param message - The error message. This will override the default
       *     message if provided.
       * @constructor
       * @internal
       */
      constructor(info, message) {
        super({ code: "installations/" + info.code, message: message || info.message });
        this.__proto__ = _FirebaseInstallationsError.prototype;
      }
    };
    exports.FirebaseInstallationsError = FirebaseInstallationsError;
    var FirebaseMessagingError = class _FirebaseMessagingError extends PrefixedFirebaseError {
      /**
       * Creates the developer-facing error corresponding to the backend error code.
       *
       * @param serverErrorCode - The server error code.
       * @param [message] The error message. The default message is used
       *     if not provided.
       * @param [rawServerResponse] The error's raw server response.
       * @returns The corresponding developer-facing error.
       * @internal
       */
      static fromServerError(serverErrorCode, message, rawServerResponse) {
        let clientCodeKey = "UNKNOWN_ERROR";
        if (serverErrorCode && serverErrorCode in MESSAGING_SERVER_TO_CLIENT_CODE) {
          clientCodeKey = MESSAGING_SERVER_TO_CLIENT_CODE[serverErrorCode];
        }
        const error = (0, deep_copy_1.deepCopy)(MessagingClientErrorCode[clientCodeKey]);
        error.message = message || error.message;
        if (clientCodeKey === "UNKNOWN_ERROR" && typeof rawServerResponse !== "undefined") {
          try {
            error.message += ` Raw server response: "${JSON.stringify(rawServerResponse)}"`;
          } catch (e) {
          }
        }
        return new _FirebaseMessagingError(error);
      }
      /**
       * @internal
       */
      static fromTopicManagementServerError(serverErrorCode, message, rawServerResponse) {
        const clientCodeKey = TOPIC_MGT_SERVER_TO_CLIENT_CODE[serverErrorCode] || "UNKNOWN_ERROR";
        const error = (0, deep_copy_1.deepCopy)(MessagingClientErrorCode[clientCodeKey]);
        error.message = message || error.message;
        if (clientCodeKey === "UNKNOWN_ERROR" && typeof rawServerResponse !== "undefined") {
          try {
            error.message += ` Raw server response: "${JSON.stringify(rawServerResponse)}"`;
          } catch (e) {
          }
        }
        return new _FirebaseMessagingError(error);
      }
      /**
       *
       * @param info - The error code info.
       * @param message - The error message. This will override the default message if provided.
       * @constructor
       * @internal
       */
      constructor(info, message) {
        super("messaging", info.code, message || info.message);
        this.__proto__ = _FirebaseMessagingError.prototype;
      }
    };
    exports.FirebaseMessagingError = FirebaseMessagingError;
    var FirebaseProjectManagementError = class _FirebaseProjectManagementError extends PrefixedFirebaseError {
      /**
       * @param code - The error code.
       * @param message - The error message.
       * @constructor
       * @internal
       */
      constructor(code, message) {
        super("project-management", code, message);
        this.__proto__ = _FirebaseProjectManagementError.prototype;
      }
    };
    exports.FirebaseProjectManagementError = FirebaseProjectManagementError;
    var AppErrorCodes = class {
    };
    exports.AppErrorCodes = AppErrorCodes;
    AppErrorCodes.APP_DELETED = "app-deleted";
    AppErrorCodes.DUPLICATE_APP = "duplicate-app";
    AppErrorCodes.INVALID_ARGUMENT = "invalid-argument";
    AppErrorCodes.INTERNAL_ERROR = "internal-error";
    AppErrorCodes.INVALID_APP_NAME = "invalid-app-name";
    AppErrorCodes.INVALID_APP_OPTIONS = "invalid-app-options";
    AppErrorCodes.INVALID_CREDENTIAL = "invalid-credential";
    AppErrorCodes.NETWORK_ERROR = "network-error";
    AppErrorCodes.NETWORK_TIMEOUT = "network-timeout";
    AppErrorCodes.NO_APP = "no-app";
    AppErrorCodes.UNABLE_TO_PARSE_RESPONSE = "unable-to-parse-response";
    var AuthClientErrorCode = class {
    };
    exports.AuthClientErrorCode = AuthClientErrorCode;
    AuthClientErrorCode.AUTH_BLOCKING_TOKEN_EXPIRED = {
      code: "auth-blocking-token-expired",
      message: "The provided Firebase Auth Blocking token is expired."
    };
    AuthClientErrorCode.BILLING_NOT_ENABLED = {
      code: "billing-not-enabled",
      message: "Feature requires billing to be enabled."
    };
    AuthClientErrorCode.CLAIMS_TOO_LARGE = {
      code: "claims-too-large",
      message: "Developer claims maximum payload size exceeded."
    };
    AuthClientErrorCode.CONFIGURATION_EXISTS = {
      code: "configuration-exists",
      message: "A configuration already exists with the provided identifier."
    };
    AuthClientErrorCode.CONFIGURATION_NOT_FOUND = {
      code: "configuration-not-found",
      message: "There is no configuration corresponding to the provided identifier."
    };
    AuthClientErrorCode.ID_TOKEN_EXPIRED = {
      code: "id-token-expired",
      message: "The provided Firebase ID token is expired."
    };
    AuthClientErrorCode.INVALID_ARGUMENT = {
      code: "argument-error",
      message: "Invalid argument provided."
    };
    AuthClientErrorCode.INVALID_CONFIG = {
      code: "invalid-config",
      message: "The provided configuration is invalid."
    };
    AuthClientErrorCode.EMAIL_ALREADY_EXISTS = {
      code: "email-already-exists",
      message: "The email address is already in use by another account."
    };
    AuthClientErrorCode.EMAIL_NOT_FOUND = {
      code: "email-not-found",
      message: "There is no user record corresponding to the provided email."
    };
    AuthClientErrorCode.FORBIDDEN_CLAIM = {
      code: "reserved-claim",
      message: "The specified developer claim is reserved and cannot be specified."
    };
    AuthClientErrorCode.INVALID_ID_TOKEN = {
      code: "invalid-id-token",
      message: "The provided ID token is not a valid Firebase ID token."
    };
    AuthClientErrorCode.ID_TOKEN_REVOKED = {
      code: "id-token-revoked",
      message: "The Firebase ID token has been revoked."
    };
    AuthClientErrorCode.INTERNAL_ERROR = {
      code: "internal-error",
      message: "An internal error has occurred."
    };
    AuthClientErrorCode.INVALID_CLAIMS = {
      code: "invalid-claims",
      message: "The provided custom claim attributes are invalid."
    };
    AuthClientErrorCode.INVALID_CONTINUE_URI = {
      code: "invalid-continue-uri",
      message: "The continue URL must be a valid URL string."
    };
    AuthClientErrorCode.INVALID_CREATION_TIME = {
      code: "invalid-creation-time",
      message: "The creation time must be a valid UTC date string."
    };
    AuthClientErrorCode.INVALID_CREDENTIAL = {
      code: "invalid-credential",
      message: "Invalid credential object provided."
    };
    AuthClientErrorCode.INVALID_DISABLED_FIELD = {
      code: "invalid-disabled-field",
      message: "The disabled field must be a boolean."
    };
    AuthClientErrorCode.INVALID_DISPLAY_NAME = {
      code: "invalid-display-name",
      message: "The displayName field must be a valid string."
    };
    AuthClientErrorCode.INVALID_DYNAMIC_LINK_DOMAIN = {
      code: "invalid-dynamic-link-domain",
      message: "The provided dynamic link domain is not configured or authorized for the current project."
    };
    AuthClientErrorCode.INVALID_EMAIL_VERIFIED = {
      code: "invalid-email-verified",
      message: "The emailVerified field must be a boolean."
    };
    AuthClientErrorCode.INVALID_EMAIL = {
      code: "invalid-email",
      message: "The email address is improperly formatted."
    };
    AuthClientErrorCode.INVALID_NEW_EMAIL = {
      code: "invalid-new-email",
      message: "The new email address is improperly formatted."
    };
    AuthClientErrorCode.INVALID_ENROLLED_FACTORS = {
      code: "invalid-enrolled-factors",
      message: "The enrolled factors must be a valid array of MultiFactorInfo objects."
    };
    AuthClientErrorCode.INVALID_ENROLLMENT_TIME = {
      code: "invalid-enrollment-time",
      message: "The second factor enrollment time must be a valid UTC date string."
    };
    AuthClientErrorCode.INVALID_HASH_ALGORITHM = {
      code: "invalid-hash-algorithm",
      message: "The hash algorithm must match one of the strings in the list of supported algorithms."
    };
    AuthClientErrorCode.INVALID_HASH_BLOCK_SIZE = {
      code: "invalid-hash-block-size",
      message: "The hash block size must be a valid number."
    };
    AuthClientErrorCode.INVALID_HASH_DERIVED_KEY_LENGTH = {
      code: "invalid-hash-derived-key-length",
      message: "The hash derived key length must be a valid number."
    };
    AuthClientErrorCode.INVALID_HASH_KEY = {
      code: "invalid-hash-key",
      message: "The hash key must a valid byte buffer."
    };
    AuthClientErrorCode.INVALID_HASH_MEMORY_COST = {
      code: "invalid-hash-memory-cost",
      message: "The hash memory cost must be a valid number."
    };
    AuthClientErrorCode.INVALID_HASH_PARALLELIZATION = {
      code: "invalid-hash-parallelization",
      message: "The hash parallelization must be a valid number."
    };
    AuthClientErrorCode.INVALID_HASH_ROUNDS = {
      code: "invalid-hash-rounds",
      message: "The hash rounds must be a valid number."
    };
    AuthClientErrorCode.INVALID_HASH_SALT_SEPARATOR = {
      code: "invalid-hash-salt-separator",
      message: "The hashing algorithm salt separator field must be a valid byte buffer."
    };
    AuthClientErrorCode.INVALID_LAST_SIGN_IN_TIME = {
      code: "invalid-last-sign-in-time",
      message: "The last sign-in time must be a valid UTC date string."
    };
    AuthClientErrorCode.INVALID_NAME = {
      code: "invalid-name",
      message: "The resource name provided is invalid."
    };
    AuthClientErrorCode.INVALID_OAUTH_CLIENT_ID = {
      code: "invalid-oauth-client-id",
      message: "The provided OAuth client ID is invalid."
    };
    AuthClientErrorCode.INVALID_PAGE_TOKEN = {
      code: "invalid-page-token",
      message: "The page token must be a valid non-empty string."
    };
    AuthClientErrorCode.INVALID_PASSWORD = {
      code: "invalid-password",
      message: "The password must be a string with at least 6 characters."
    };
    AuthClientErrorCode.INVALID_PASSWORD_HASH = {
      code: "invalid-password-hash",
      message: "The password hash must be a valid byte buffer."
    };
    AuthClientErrorCode.INVALID_PASSWORD_SALT = {
      code: "invalid-password-salt",
      message: "The password salt must be a valid byte buffer."
    };
    AuthClientErrorCode.INVALID_PHONE_NUMBER = {
      code: "invalid-phone-number",
      message: "The phone number must be a non-empty E.164 standard compliant identifier string."
    };
    AuthClientErrorCode.INVALID_PHOTO_URL = {
      code: "invalid-photo-url",
      message: "The photoURL field must be a valid URL."
    };
    AuthClientErrorCode.INVALID_PROJECT_ID = {
      code: "invalid-project-id",
      message: "Invalid parent project. Either parent project doesn't exist or didn't enable multi-tenancy."
    };
    AuthClientErrorCode.INVALID_PROVIDER_DATA = {
      code: "invalid-provider-data",
      message: "The providerData must be a valid array of UserInfo objects."
    };
    AuthClientErrorCode.INVALID_PROVIDER_ID = {
      code: "invalid-provider-id",
      message: "The providerId must be a valid supported provider identifier string."
    };
    AuthClientErrorCode.INVALID_PROVIDER_UID = {
      code: "invalid-provider-uid",
      message: "The providerUid must be a valid provider uid string."
    };
    AuthClientErrorCode.INVALID_OAUTH_RESPONSETYPE = {
      code: "invalid-oauth-responsetype",
      message: "Only exactly one OAuth responseType should be set to true."
    };
    AuthClientErrorCode.INVALID_SESSION_COOKIE_DURATION = {
      code: "invalid-session-cookie-duration",
      message: "The session cookie duration must be a valid number in milliseconds between 5 minutes and 2 weeks."
    };
    AuthClientErrorCode.INVALID_TENANT_ID = {
      code: "invalid-tenant-id",
      message: "The tenant ID must be a valid non-empty string."
    };
    AuthClientErrorCode.INVALID_TENANT_TYPE = {
      code: "invalid-tenant-type",
      message: 'Tenant type must be either "full_service" or "lightweight".'
    };
    AuthClientErrorCode.INVALID_TESTING_PHONE_NUMBER = {
      code: "invalid-testing-phone-number",
      message: "Invalid testing phone number or invalid test code provided."
    };
    AuthClientErrorCode.INVALID_UID = {
      code: "invalid-uid",
      message: "The uid must be a non-empty string with at most 128 characters."
    };
    AuthClientErrorCode.INVALID_USER_IMPORT = {
      code: "invalid-user-import",
      message: "The user record to import is invalid."
    };
    AuthClientErrorCode.INVALID_TOKENS_VALID_AFTER_TIME = {
      code: "invalid-tokens-valid-after-time",
      message: "The tokensValidAfterTime must be a valid UTC number in seconds."
    };
    AuthClientErrorCode.MISMATCHING_TENANT_ID = {
      code: "mismatching-tenant-id",
      message: "User tenant ID does not match with the current TenantAwareAuth tenant ID."
    };
    AuthClientErrorCode.MISSING_ANDROID_PACKAGE_NAME = {
      code: "missing-android-pkg-name",
      message: "An Android Package Name must be provided if the Android App is required to be installed."
    };
    AuthClientErrorCode.MISSING_CONFIG = {
      code: "missing-config",
      message: "The provided configuration is missing required attributes."
    };
    AuthClientErrorCode.MISSING_CONTINUE_URI = {
      code: "missing-continue-uri",
      message: "A valid continue URL must be provided in the request."
    };
    AuthClientErrorCode.MISSING_DISPLAY_NAME = {
      code: "missing-display-name",
      message: "The resource being created or edited is missing a valid display name."
    };
    AuthClientErrorCode.MISSING_EMAIL = {
      code: "missing-email",
      message: "The email is required for the specified action. For example, a multi-factor user requires a verified email."
    };
    AuthClientErrorCode.MISSING_IOS_BUNDLE_ID = {
      code: "missing-ios-bundle-id",
      message: "The request is missing an iOS Bundle ID."
    };
    AuthClientErrorCode.MISSING_ISSUER = {
      code: "missing-issuer",
      message: "The OAuth/OIDC configuration issuer must not be empty."
    };
    AuthClientErrorCode.MISSING_HASH_ALGORITHM = {
      code: "missing-hash-algorithm",
      message: "Importing users with password hashes requires that the hashing algorithm and its parameters be provided."
    };
    AuthClientErrorCode.MISSING_OAUTH_CLIENT_ID = {
      code: "missing-oauth-client-id",
      message: "The OAuth/OIDC configuration client ID must not be empty."
    };
    AuthClientErrorCode.MISSING_OAUTH_CLIENT_SECRET = {
      code: "missing-oauth-client-secret",
      message: "The OAuth configuration client secret is required to enable OIDC code flow."
    };
    AuthClientErrorCode.MISSING_PROVIDER_ID = {
      code: "missing-provider-id",
      message: "A valid provider ID must be provided in the request."
    };
    AuthClientErrorCode.MISSING_SAML_RELYING_PARTY_CONFIG = {
      code: "missing-saml-relying-party-config",
      message: "The SAML configuration provided is missing a relying party configuration."
    };
    AuthClientErrorCode.MAXIMUM_TEST_PHONE_NUMBER_EXCEEDED = {
      code: "test-phone-number-limit-exceeded",
      message: "The maximum allowed number of test phone number / code pairs has been exceeded."
    };
    AuthClientErrorCode.MAXIMUM_USER_COUNT_EXCEEDED = {
      code: "maximum-user-count-exceeded",
      message: "The maximum allowed number of users to import has been exceeded."
    };
    AuthClientErrorCode.MISSING_UID = {
      code: "missing-uid",
      message: "A uid identifier is required for the current operation."
    };
    AuthClientErrorCode.OPERATION_NOT_ALLOWED = {
      code: "operation-not-allowed",
      message: "The given sign-in provider is disabled for this Firebase project. Enable it in the Firebase console, under the sign-in method tab of the Auth section."
    };
    AuthClientErrorCode.PHONE_NUMBER_ALREADY_EXISTS = {
      code: "phone-number-already-exists",
      message: "The user with the provided phone number already exists."
    };
    AuthClientErrorCode.PROJECT_NOT_FOUND = {
      code: "project-not-found",
      message: "No Firebase project was found for the provided credential."
    };
    AuthClientErrorCode.INSUFFICIENT_PERMISSION = {
      code: "insufficient-permission",
      message: 'Credential implementation provided to initializeApp() via the "credential" property has insufficient permission to access the requested resource. See https://firebase.google.com/docs/admin/setup for details on how to authenticate this SDK with appropriate permissions.'
    };
    AuthClientErrorCode.QUOTA_EXCEEDED = {
      code: "quota-exceeded",
      message: "The project quota for the specified operation has been exceeded."
    };
    AuthClientErrorCode.SECOND_FACTOR_LIMIT_EXCEEDED = {
      code: "second-factor-limit-exceeded",
      message: "The maximum number of allowed second factors on a user has been exceeded."
    };
    AuthClientErrorCode.SECOND_FACTOR_UID_ALREADY_EXISTS = {
      code: "second-factor-uid-already-exists",
      message: 'The specified second factor "uid" already exists.'
    };
    AuthClientErrorCode.SESSION_COOKIE_EXPIRED = {
      code: "session-cookie-expired",
      message: "The Firebase session cookie is expired."
    };
    AuthClientErrorCode.SESSION_COOKIE_REVOKED = {
      code: "session-cookie-revoked",
      message: "The Firebase session cookie has been revoked."
    };
    AuthClientErrorCode.TENANT_NOT_FOUND = {
      code: "tenant-not-found",
      message: "There is no tenant corresponding to the provided identifier."
    };
    AuthClientErrorCode.UID_ALREADY_EXISTS = {
      code: "uid-already-exists",
      message: "The user with the provided uid already exists."
    };
    AuthClientErrorCode.UNAUTHORIZED_DOMAIN = {
      code: "unauthorized-continue-uri",
      message: "The domain of the continue URL is not whitelisted. Whitelist the domain in the Firebase console."
    };
    AuthClientErrorCode.UNSUPPORTED_FIRST_FACTOR = {
      code: "unsupported-first-factor",
      message: "A multi-factor user requires a supported first factor."
    };
    AuthClientErrorCode.UNSUPPORTED_SECOND_FACTOR = {
      code: "unsupported-second-factor",
      message: "The request specified an unsupported type of second factor."
    };
    AuthClientErrorCode.UNSUPPORTED_TENANT_OPERATION = {
      code: "unsupported-tenant-operation",
      message: "This operation is not supported in a multi-tenant context."
    };
    AuthClientErrorCode.UNVERIFIED_EMAIL = {
      code: "unverified-email",
      message: "A verified email is required for the specified action. For example, a multi-factor user requires a verified email."
    };
    AuthClientErrorCode.USER_NOT_FOUND = {
      code: "user-not-found",
      message: "There is no user record corresponding to the provided identifier."
    };
    AuthClientErrorCode.NOT_FOUND = {
      code: "not-found",
      message: "The requested resource was not found."
    };
    AuthClientErrorCode.USER_DISABLED = {
      code: "user-disabled",
      message: "The user record is disabled."
    };
    AuthClientErrorCode.USER_NOT_DISABLED = {
      code: "user-not-disabled",
      message: "The user must be disabled in order to bulk delete it (or you must pass force=true)."
    };
    AuthClientErrorCode.INVALID_RECAPTCHA_ACTION = {
      code: "invalid-recaptcha-action",
      message: 'reCAPTCHA action must be "BLOCK".'
    };
    AuthClientErrorCode.INVALID_RECAPTCHA_ENFORCEMENT_STATE = {
      code: "invalid-recaptcha-enforcement-state",
      message: 'reCAPTCHA enforcement state must be either "OFF", "AUDIT" or "ENFORCE".'
    };
    AuthClientErrorCode.RECAPTCHA_NOT_ENABLED = {
      code: "racaptcha-not-enabled",
      message: "reCAPTCHA enterprise is not enabled."
    };
    var MessagingClientErrorCode = class {
    };
    exports.MessagingClientErrorCode = MessagingClientErrorCode;
    MessagingClientErrorCode.INVALID_ARGUMENT = {
      code: "invalid-argument",
      message: "Invalid argument provided."
    };
    MessagingClientErrorCode.INVALID_RECIPIENT = {
      code: "invalid-recipient",
      message: "Invalid message recipient provided."
    };
    MessagingClientErrorCode.INVALID_PAYLOAD = {
      code: "invalid-payload",
      message: "Invalid message payload provided."
    };
    MessagingClientErrorCode.INVALID_DATA_PAYLOAD_KEY = {
      code: "invalid-data-payload-key",
      message: "The data message payload contains an invalid key. See the reference documentation for the DataMessagePayload type for restricted keys."
    };
    MessagingClientErrorCode.PAYLOAD_SIZE_LIMIT_EXCEEDED = {
      code: "payload-size-limit-exceeded",
      message: "The provided message payload exceeds the FCM size limits. See the error documentation for more details."
    };
    MessagingClientErrorCode.INVALID_OPTIONS = {
      code: "invalid-options",
      message: "Invalid message options provided."
    };
    MessagingClientErrorCode.INVALID_REGISTRATION_TOKEN = {
      code: "invalid-registration-token",
      message: "Invalid registration token provided. Make sure it matches the registration token the client app receives from registering with FCM."
    };
    MessagingClientErrorCode.REGISTRATION_TOKEN_NOT_REGISTERED = {
      code: "registration-token-not-registered",
      message: "The provided registration token is not registered. A previously valid registration token can be unregistered for a variety of reasons. See the error documentation for more details. Remove this registration token and stop using it to send messages."
    };
    MessagingClientErrorCode.MISMATCHED_CREDENTIAL = {
      code: "mismatched-credential",
      message: "The credential used to authenticate this SDK does not have permission to send messages to the device corresponding to the provided registration token. Make sure the credential and registration token both belong to the same Firebase project."
    };
    MessagingClientErrorCode.INVALID_PACKAGE_NAME = {
      code: "invalid-package-name",
      message: 'The message was addressed to a registration token whose package name does not match the provided "restrictedPackageName" option.'
    };
    MessagingClientErrorCode.DEVICE_MESSAGE_RATE_EXCEEDED = {
      code: "device-message-rate-exceeded",
      message: "The rate of messages to a particular device is too high. Reduce the number of messages sent to this device and do not immediately retry sending to this device."
    };
    MessagingClientErrorCode.TOPICS_MESSAGE_RATE_EXCEEDED = {
      code: "topics-message-rate-exceeded",
      message: "The rate of messages to subscribers to a particular topic is too high. Reduce the number of messages sent for this topic, and do not immediately retry sending to this topic."
    };
    MessagingClientErrorCode.MESSAGE_RATE_EXCEEDED = {
      code: "message-rate-exceeded",
      message: "Sending limit exceeded for the message target."
    };
    MessagingClientErrorCode.THIRD_PARTY_AUTH_ERROR = {
      code: "third-party-auth-error",
      message: "A message targeted to an iOS device could not be sent because the required APNs SSL certificate was not uploaded or has expired. Check the validity of your development and production certificates."
    };
    MessagingClientErrorCode.TOO_MANY_TOPICS = {
      code: "too-many-topics",
      message: "The maximum number of topics the provided registration token can be subscribed to has been exceeded."
    };
    MessagingClientErrorCode.AUTHENTICATION_ERROR = {
      code: "authentication-error",
      message: "An error occurred when trying to authenticate to the FCM servers. Make sure the credential used to authenticate this SDK has the proper permissions. See https://firebase.google.com/docs/admin/setup for setup instructions."
    };
    MessagingClientErrorCode.SERVER_UNAVAILABLE = {
      code: "server-unavailable",
      message: "The FCM server could not process the request in time. See the error documentation for more details."
    };
    MessagingClientErrorCode.INTERNAL_ERROR = {
      code: "internal-error",
      message: "An internal error has occurred. Please retry the request."
    };
    MessagingClientErrorCode.UNKNOWN_ERROR = {
      code: "unknown-error",
      message: "An unknown server error was returned."
    };
    var InstallationsClientErrorCode = class {
    };
    exports.InstallationsClientErrorCode = InstallationsClientErrorCode;
    InstallationsClientErrorCode.INVALID_ARGUMENT = {
      code: "invalid-argument",
      message: "Invalid argument provided."
    };
    InstallationsClientErrorCode.INVALID_PROJECT_ID = {
      code: "invalid-project-id",
      message: "Invalid project ID provided."
    };
    InstallationsClientErrorCode.INVALID_INSTALLATION_ID = {
      code: "invalid-installation-id",
      message: "Invalid installation ID provided."
    };
    InstallationsClientErrorCode.API_ERROR = {
      code: "api-error",
      message: "Installation ID API call failed."
    };
    var InstanceIdClientErrorCode = class extends InstallationsClientErrorCode {
    };
    exports.InstanceIdClientErrorCode = InstanceIdClientErrorCode;
    InstanceIdClientErrorCode.INVALID_INSTANCE_ID = {
      code: "invalid-instance-id",
      message: "Invalid instance ID provided."
    };
    var AUTH_SERVER_TO_CLIENT_CODE = {
      // Feature being configured or used requires a billing account.
      BILLING_NOT_ENABLED: "BILLING_NOT_ENABLED",
      // Claims payload is too large.
      CLAIMS_TOO_LARGE: "CLAIMS_TOO_LARGE",
      // Configuration being added already exists.
      CONFIGURATION_EXISTS: "CONFIGURATION_EXISTS",
      // Configuration not found.
      CONFIGURATION_NOT_FOUND: "CONFIGURATION_NOT_FOUND",
      // Provided credential has insufficient permissions.
      INSUFFICIENT_PERMISSION: "INSUFFICIENT_PERMISSION",
      // Provided configuration has invalid fields.
      INVALID_CONFIG: "INVALID_CONFIG",
      // Provided configuration identifier is invalid.
      INVALID_CONFIG_ID: "INVALID_PROVIDER_ID",
      // ActionCodeSettings missing continue URL.
      INVALID_CONTINUE_URI: "INVALID_CONTINUE_URI",
      // Dynamic link domain in provided ActionCodeSettings is not authorized.
      INVALID_DYNAMIC_LINK_DOMAIN: "INVALID_DYNAMIC_LINK_DOMAIN",
      // uploadAccount provides an email that already exists.
      DUPLICATE_EMAIL: "EMAIL_ALREADY_EXISTS",
      // uploadAccount provides a localId that already exists.
      DUPLICATE_LOCAL_ID: "UID_ALREADY_EXISTS",
      // Request specified a multi-factor enrollment ID that already exists.
      DUPLICATE_MFA_ENROLLMENT_ID: "SECOND_FACTOR_UID_ALREADY_EXISTS",
      // setAccountInfo email already exists.
      EMAIL_EXISTS: "EMAIL_ALREADY_EXISTS",
      // /accounts:sendOobCode for password reset when user is not found.
      EMAIL_NOT_FOUND: "EMAIL_NOT_FOUND",
      // Reserved claim name.
      FORBIDDEN_CLAIM: "FORBIDDEN_CLAIM",
      // Invalid claims provided.
      INVALID_CLAIMS: "INVALID_CLAIMS",
      // Invalid session cookie duration.
      INVALID_DURATION: "INVALID_SESSION_COOKIE_DURATION",
      // Invalid email provided.
      INVALID_EMAIL: "INVALID_EMAIL",
      // Invalid new email provided.
      INVALID_NEW_EMAIL: "INVALID_NEW_EMAIL",
      // Invalid tenant display name. This can be thrown on CreateTenant and UpdateTenant.
      INVALID_DISPLAY_NAME: "INVALID_DISPLAY_NAME",
      // Invalid ID token provided.
      INVALID_ID_TOKEN: "INVALID_ID_TOKEN",
      // Invalid tenant/parent resource name.
      INVALID_NAME: "INVALID_NAME",
      // OIDC configuration has an invalid OAuth client ID.
      INVALID_OAUTH_CLIENT_ID: "INVALID_OAUTH_CLIENT_ID",
      // Invalid page token.
      INVALID_PAGE_SELECTION: "INVALID_PAGE_TOKEN",
      // Invalid phone number.
      INVALID_PHONE_NUMBER: "INVALID_PHONE_NUMBER",
      // Invalid agent project. Either agent project doesn't exist or didn't enable multi-tenancy.
      INVALID_PROJECT_ID: "INVALID_PROJECT_ID",
      // Invalid provider ID.
      INVALID_PROVIDER_ID: "INVALID_PROVIDER_ID",
      // Invalid service account.
      INVALID_SERVICE_ACCOUNT: "INVALID_SERVICE_ACCOUNT",
      // Invalid testing phone number.
      INVALID_TESTING_PHONE_NUMBER: "INVALID_TESTING_PHONE_NUMBER",
      // Invalid tenant type.
      INVALID_TENANT_TYPE: "INVALID_TENANT_TYPE",
      // Missing Android package name.
      MISSING_ANDROID_PACKAGE_NAME: "MISSING_ANDROID_PACKAGE_NAME",
      // Missing configuration.
      MISSING_CONFIG: "MISSING_CONFIG",
      // Missing configuration identifier.
      MISSING_CONFIG_ID: "MISSING_PROVIDER_ID",
      // Missing tenant display name: This can be thrown on CreateTenant and UpdateTenant.
      MISSING_DISPLAY_NAME: "MISSING_DISPLAY_NAME",
      // Email is required for the specified action. For example a multi-factor user requires
      // a verified email.
      MISSING_EMAIL: "MISSING_EMAIL",
      // Missing iOS bundle ID.
      MISSING_IOS_BUNDLE_ID: "MISSING_IOS_BUNDLE_ID",
      // Missing OIDC issuer.
      MISSING_ISSUER: "MISSING_ISSUER",
      // No localId provided (deleteAccount missing localId).
      MISSING_LOCAL_ID: "MISSING_UID",
      // OIDC configuration is missing an OAuth client ID.
      MISSING_OAUTH_CLIENT_ID: "MISSING_OAUTH_CLIENT_ID",
      // Missing provider ID.
      MISSING_PROVIDER_ID: "MISSING_PROVIDER_ID",
      // Missing SAML RP config.
      MISSING_SAML_RELYING_PARTY_CONFIG: "MISSING_SAML_RELYING_PARTY_CONFIG",
      // Empty user list in uploadAccount.
      MISSING_USER_ACCOUNT: "MISSING_UID",
      // Password auth disabled in console.
      OPERATION_NOT_ALLOWED: "OPERATION_NOT_ALLOWED",
      // Provided credential has insufficient permissions.
      PERMISSION_DENIED: "INSUFFICIENT_PERMISSION",
      // Phone number already exists.
      PHONE_NUMBER_EXISTS: "PHONE_NUMBER_ALREADY_EXISTS",
      // Project not found.
      PROJECT_NOT_FOUND: "PROJECT_NOT_FOUND",
      // In multi-tenancy context: project creation quota exceeded.
      QUOTA_EXCEEDED: "QUOTA_EXCEEDED",
      // Currently only 5 second factors can be set on the same user.
      SECOND_FACTOR_LIMIT_EXCEEDED: "SECOND_FACTOR_LIMIT_EXCEEDED",
      // Tenant not found.
      TENANT_NOT_FOUND: "TENANT_NOT_FOUND",
      // Tenant ID mismatch.
      TENANT_ID_MISMATCH: "MISMATCHING_TENANT_ID",
      // Token expired error.
      TOKEN_EXPIRED: "ID_TOKEN_EXPIRED",
      // Continue URL provided in ActionCodeSettings has a domain that is not whitelisted.
      UNAUTHORIZED_DOMAIN: "UNAUTHORIZED_DOMAIN",
      // A multi-factor user requires a supported first factor.
      UNSUPPORTED_FIRST_FACTOR: "UNSUPPORTED_FIRST_FACTOR",
      // The request specified an unsupported type of second factor.
      UNSUPPORTED_SECOND_FACTOR: "UNSUPPORTED_SECOND_FACTOR",
      // Operation is not supported in a multi-tenant context.
      UNSUPPORTED_TENANT_OPERATION: "UNSUPPORTED_TENANT_OPERATION",
      // A verified email is required for the specified action. For example a multi-factor user
      // requires a verified email.
      UNVERIFIED_EMAIL: "UNVERIFIED_EMAIL",
      // User on which action is to be performed is not found.
      USER_NOT_FOUND: "USER_NOT_FOUND",
      // User record is disabled.
      USER_DISABLED: "USER_DISABLED",
      // Password provided is too weak.
      WEAK_PASSWORD: "INVALID_PASSWORD",
      // Unrecognized reCAPTCHA action.
      INVALID_RECAPTCHA_ACTION: "INVALID_RECAPTCHA_ACTION",
      // Unrecognized reCAPTCHA enforcement state.
      INVALID_RECAPTCHA_ENFORCEMENT_STATE: "INVALID_RECAPTCHA_ENFORCEMENT_STATE",
      // reCAPTCHA is not enabled for account defender.
      RECAPTCHA_NOT_ENABLED: "RECAPTCHA_NOT_ENABLED"
    };
    var MESSAGING_SERVER_TO_CLIENT_CODE = {
      /* GENERIC ERRORS */
      // Generic invalid message parameter provided.
      InvalidParameters: "INVALID_ARGUMENT",
      // Mismatched sender ID.
      MismatchSenderId: "MISMATCHED_CREDENTIAL",
      // FCM server unavailable.
      Unavailable: "SERVER_UNAVAILABLE",
      // FCM server internal error.
      InternalServerError: "INTERNAL_ERROR",
      /* SEND ERRORS */
      // Invalid registration token format.
      InvalidRegistration: "INVALID_REGISTRATION_TOKEN",
      // Registration token is not registered.
      NotRegistered: "REGISTRATION_TOKEN_NOT_REGISTERED",
      // Registration token does not match restricted package name.
      InvalidPackageName: "INVALID_PACKAGE_NAME",
      // Message payload size limit exceeded.
      MessageTooBig: "PAYLOAD_SIZE_LIMIT_EXCEEDED",
      // Invalid key in the data message payload.
      InvalidDataKey: "INVALID_DATA_PAYLOAD_KEY",
      // Invalid time to live option.
      InvalidTtl: "INVALID_OPTIONS",
      // Device message rate exceeded.
      DeviceMessageRateExceeded: "DEVICE_MESSAGE_RATE_EXCEEDED",
      // Topics message rate exceeded.
      TopicsMessageRateExceeded: "TOPICS_MESSAGE_RATE_EXCEEDED",
      // Invalid APNs credentials.
      InvalidApnsCredential: "THIRD_PARTY_AUTH_ERROR",
      /* FCM v1 canonical error codes */
      NOT_FOUND: "REGISTRATION_TOKEN_NOT_REGISTERED",
      PERMISSION_DENIED: "MISMATCHED_CREDENTIAL",
      RESOURCE_EXHAUSTED: "MESSAGE_RATE_EXCEEDED",
      UNAUTHENTICATED: "THIRD_PARTY_AUTH_ERROR",
      /* FCM v1 new error codes */
      APNS_AUTH_ERROR: "THIRD_PARTY_AUTH_ERROR",
      INTERNAL: "INTERNAL_ERROR",
      INVALID_ARGUMENT: "INVALID_ARGUMENT",
      QUOTA_EXCEEDED: "MESSAGE_RATE_EXCEEDED",
      SENDER_ID_MISMATCH: "MISMATCHED_CREDENTIAL",
      THIRD_PARTY_AUTH_ERROR: "THIRD_PARTY_AUTH_ERROR",
      UNAVAILABLE: "SERVER_UNAVAILABLE",
      UNREGISTERED: "REGISTRATION_TOKEN_NOT_REGISTERED",
      UNSPECIFIED_ERROR: "UNKNOWN_ERROR"
    };
    var TOPIC_MGT_SERVER_TO_CLIENT_CODE = {
      /* TOPIC SUBSCRIPTION MANAGEMENT ERRORS */
      NOT_FOUND: "REGISTRATION_TOKEN_NOT_REGISTERED",
      INVALID_ARGUMENT: "INVALID_REGISTRATION_TOKEN",
      TOO_MANY_TOPICS: "TOO_MANY_TOPICS",
      RESOURCE_EXHAUSTED: "TOO_MANY_TOPICS",
      PERMISSION_DENIED: "AUTHENTICATION_ERROR",
      DEADLINE_EXCEEDED: "SERVER_UNAVAILABLE",
      INTERNAL: "INTERNAL_ERROR",
      UNKNOWN: "UNKNOWN_ERROR"
    };
  }
});

// ../../app/node_modules/firebase-admin/lib/utils/validator.js
var require_validator = __commonJS({
  "../../app/node_modules/firebase-admin/lib/utils/validator.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.isTaskId = exports.isTopic = exports.isURL = exports.isUTCDateString = exports.isISODateString = exports.isPhoneNumber = exports.isEmail = exports.isPassword = exports.isUid = exports.isNonNullObject = exports.isObject = exports.isNonEmptyString = exports.isBase64String = exports.isString = exports.isNumber = exports.isBoolean = exports.isNonEmptyArray = exports.isArray = exports.isBuffer = void 0;
    var url = __require("url");
    function isBuffer(value) {
      return value instanceof Buffer;
    }
    exports.isBuffer = isBuffer;
    function isArray(value) {
      return Array.isArray(value);
    }
    exports.isArray = isArray;
    function isNonEmptyArray(value) {
      return isArray(value) && value.length !== 0;
    }
    exports.isNonEmptyArray = isNonEmptyArray;
    function isBoolean(value) {
      return typeof value === "boolean";
    }
    exports.isBoolean = isBoolean;
    function isNumber(value) {
      return typeof value === "number" && !isNaN(value);
    }
    exports.isNumber = isNumber;
    function isString(value) {
      return typeof value === "string";
    }
    exports.isString = isString;
    function isBase64String(value) {
      if (!isString(value)) {
        return false;
      }
      return /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(value);
    }
    exports.isBase64String = isBase64String;
    function isNonEmptyString(value) {
      return isString(value) && value !== "";
    }
    exports.isNonEmptyString = isNonEmptyString;
    function isObject(value) {
      return typeof value === "object" && !isArray(value);
    }
    exports.isObject = isObject;
    function isNonNullObject(value) {
      return isObject(value) && value !== null;
    }
    exports.isNonNullObject = isNonNullObject;
    function isUid(uid) {
      return typeof uid === "string" && uid.length > 0 && uid.length <= 128;
    }
    exports.isUid = isUid;
    function isPassword(password) {
      return typeof password === "string" && password.length >= 6;
    }
    exports.isPassword = isPassword;
    function isEmail(email) {
      if (typeof email !== "string") {
        return false;
      }
      const re = /^[^@]+@[^@]+$/;
      return re.test(email);
    }
    exports.isEmail = isEmail;
    function isPhoneNumber(phoneNumber) {
      if (typeof phoneNumber !== "string") {
        return false;
      }
      const re1 = /^\+/;
      const re2 = /[\da-zA-Z]+/;
      return re1.test(phoneNumber) && re2.test(phoneNumber);
    }
    exports.isPhoneNumber = isPhoneNumber;
    function isISODateString(dateString) {
      try {
        return isNonEmptyString(dateString) && new Date(dateString).toISOString() === dateString;
      } catch (e) {
        return false;
      }
    }
    exports.isISODateString = isISODateString;
    function isUTCDateString(dateString) {
      try {
        return isNonEmptyString(dateString) && new Date(dateString).toUTCString() === dateString;
      } catch (e) {
        return false;
      }
    }
    exports.isUTCDateString = isUTCDateString;
    function isURL(urlStr) {
      if (typeof urlStr !== "string") {
        return false;
      }
      const re = /[^a-z0-9:/?#[\]@!$&'()*+,;=.\-_~%]/i;
      if (re.test(urlStr)) {
        return false;
      }
      try {
        const uri = url.parse(urlStr);
        const scheme = uri.protocol;
        const slashes = uri.slashes;
        const hostname = uri.hostname;
        const pathname = uri.pathname;
        if (scheme !== "http:" && scheme !== "https:" || !slashes) {
          return false;
        }
        if (!hostname || !/^[a-zA-Z0-9]+[\w-]*([.]?[a-zA-Z0-9]+[\w-]*)*$/.test(hostname)) {
          return false;
        }
        const pathnameRe = /^(\/[\w\-.~!$'()*+,;=:@%]+)*\/?$/;
        if (pathname && pathname !== "/" && !pathnameRe.test(pathname)) {
          return false;
        }
      } catch (e) {
        return false;
      }
      return true;
    }
    exports.isURL = isURL;
    function isTopic(topic) {
      if (typeof topic !== "string") {
        return false;
      }
      const VALID_TOPIC_REGEX = /^(\/topics\/)?(private\/)?[a-zA-Z0-9-_.~%]+$/;
      return VALID_TOPIC_REGEX.test(topic);
    }
    exports.isTopic = isTopic;
    function isTaskId(taskId) {
      if (typeof taskId !== "string") {
        return false;
      }
      const VALID_TASK_ID_REGEX = /^[A-Za-z0-9_-]+$/;
      return VALID_TASK_ID_REGEX.test(taskId);
    }
    exports.isTaskId = isTaskId;
  }
});

// ../../app/node_modules/firebase-admin/lib/utils/api-request.js
var require_api_request = __commonJS({
  "../../app/node_modules/firebase-admin/lib/utils/api-request.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.Http2SessionHandler = exports.ExponentialBackoffPoller = exports.ApiSettings = exports.AuthorizedHttp2Client = exports.AuthorizedHttpClient = exports.parseHttpResponse = exports.Http2Client = exports.HttpClient = exports.RequestClient = exports.defaultRetryConfig = exports.RequestResponseError = void 0;
    var error_1 = require_error();
    var validator = require_validator();
    var http = __require("http");
    var https = __require("https");
    var http2 = __require("http2");
    var url = __require("url");
    var events_1 = __require("events");
    var DefaultRequestResponse = class {
      /**
       * Constructs a new `RequestResponse` from the given `LowLevelResponse`.
       */
      constructor(resp) {
        this.status = resp.status;
        this.headers = resp.headers;
        this.text = resp.data;
        try {
          if (!resp.data) {
            throw new error_1.FirebaseAppError(error_1.AppErrorCodes.INTERNAL_ERROR, "HTTP response missing data.");
          }
          this.parsedData = JSON.parse(resp.data);
        } catch (err) {
          this.parsedData = void 0;
          this.parseError = err;
        }
        this.request = `${resp.config.method} ${resp.config.url}`;
      }
      get data() {
        if (this.isJson()) {
          return this.parsedData;
        }
        throw new error_1.FirebaseAppError(error_1.AppErrorCodes.UNABLE_TO_PARSE_RESPONSE, `Error while parsing response data: "${this.parseError.toString()}". Raw server response: "${this.text}". Status code: "${this.status}". Outgoing request: "${this.request}."`);
      }
      isJson() {
        return typeof this.parsedData !== "undefined";
      }
    };
    var MultipartRequestResponse = class {
      constructor(resp) {
        this.status = resp.status;
        this.headers = resp.headers;
        this.multipart = resp.multipart;
      }
      get text() {
        throw new error_1.FirebaseAppError(error_1.AppErrorCodes.UNABLE_TO_PARSE_RESPONSE, "Unable to parse multipart payload as text");
      }
      get data() {
        throw new error_1.FirebaseAppError(error_1.AppErrorCodes.UNABLE_TO_PARSE_RESPONSE, "Unable to parse multipart payload as JSON");
      }
      isJson() {
        return false;
      }
    };
    var RequestResponseError = class _RequestResponseError extends Error {
      constructor(response) {
        super(`Server responded with status ${response.status}.`);
        this.response = response;
        Object.setPrototypeOf(this, _RequestResponseError.prototype);
      }
    };
    exports.RequestResponseError = RequestResponseError;
    function defaultRetryConfig() {
      return {
        maxRetries: 4,
        statusCodes: [503],
        ioErrorCodes: ["ECONNRESET", "ETIMEDOUT"],
        backOffFactor: 0.5,
        maxDelayInMillis: 60 * 1e3
      };
    }
    exports.defaultRetryConfig = defaultRetryConfig;
    function validateRetryConfig(retry) {
      if (!validator.isNumber(retry.maxRetries) || retry.maxRetries < 0) {
        throw new error_1.FirebaseAppError(error_1.AppErrorCodes.INVALID_ARGUMENT, "maxRetries must be a non-negative integer");
      }
      if (typeof retry.backOffFactor !== "undefined") {
        if (!validator.isNumber(retry.backOffFactor) || retry.backOffFactor < 0) {
          throw new error_1.FirebaseAppError(error_1.AppErrorCodes.INVALID_ARGUMENT, "backOffFactor must be a non-negative number");
        }
      }
      if (!validator.isNumber(retry.maxDelayInMillis) || retry.maxDelayInMillis < 0) {
        throw new error_1.FirebaseAppError(error_1.AppErrorCodes.INVALID_ARGUMENT, "maxDelayInMillis must be a non-negative integer");
      }
      if (typeof retry.statusCodes !== "undefined" && !validator.isArray(retry.statusCodes)) {
        throw new error_1.FirebaseAppError(error_1.AppErrorCodes.INVALID_ARGUMENT, "statusCodes must be an array");
      }
      if (typeof retry.ioErrorCodes !== "undefined" && !validator.isArray(retry.ioErrorCodes)) {
        throw new error_1.FirebaseAppError(error_1.AppErrorCodes.INVALID_ARGUMENT, "ioErrorCodes must be an array");
      }
    }
    var RequestClient = class {
      constructor(retry = defaultRetryConfig()) {
        if (retry) {
          this.retry = retry;
          validateRetryConfig(this.retry);
        }
      }
      createRequestResponse(resp) {
        if (resp.multipart) {
          return new MultipartRequestResponse(resp);
        }
        return new DefaultRequestResponse(resp);
      }
      waitForRetry(delayMillis) {
        if (delayMillis > 0) {
          return new Promise((resolve) => {
            setTimeout(resolve, delayMillis);
          });
        }
        return Promise.resolve();
      }
      /**
       * Checks if a failed request is eligible for a retry, and if so returns the duration to wait before initiating
       * the retry.
       *
       * @param retryAttempts - Number of retries completed up to now.
       * @param err - The last encountered error.
       * @returns A 2-tuple where the 1st element is the duration to wait before another retry, and the
       *     2nd element is a boolean indicating whether the request is eligible for a retry or not.
       */
      getRetryDelayMillis(retryAttempts, err) {
        if (!this.isRetryEligible(retryAttempts, err)) {
          return [0, false];
        }
        const response = err.response;
        if (response && response.headers["retry-after"]) {
          const delayMillis = this.parseRetryAfterIntoMillis(response.headers["retry-after"]);
          if (delayMillis > 0) {
            return [delayMillis, true];
          }
        }
        return [this.backOffDelayMillis(retryAttempts), true];
      }
      isRetryEligible(retryAttempts, err) {
        if (!this.retry) {
          return false;
        }
        if (retryAttempts >= this.retry.maxRetries) {
          return false;
        }
        if (err.response) {
          const statusCodes = this.retry.statusCodes || [];
          return statusCodes.indexOf(err.response.status) !== -1;
        }
        if (err.code) {
          const retryCodes = this.retry.ioErrorCodes || [];
          return retryCodes.indexOf(err.code) !== -1;
        }
        return false;
      }
      /**???
       * Parses the Retry-After header as a milliseconds value. Return value is negative if the Retry-After header
       * contains an expired timestamp or otherwise malformed.
       */
      parseRetryAfterIntoMillis(retryAfter) {
        const delaySeconds = parseInt(retryAfter, 10);
        if (!isNaN(delaySeconds)) {
          return delaySeconds * 1e3;
        }
        const date = new Date(retryAfter);
        if (!isNaN(date.getTime())) {
          return date.getTime() - Date.now();
        }
        return -1;
      }
      backOffDelayMillis(retryAttempts) {
        if (retryAttempts === 0) {
          return 0;
        }
        if (!this.retry) {
          throw new error_1.FirebaseAppError(error_1.AppErrorCodes.INTERNAL_ERROR, "Expected this.retry to exist.");
        }
        const backOffFactor = this.retry.backOffFactor || 0;
        const delayInSeconds = 2 ** retryAttempts * backOffFactor;
        return Math.min(delayInSeconds * 1e3, this.retry.maxDelayInMillis);
      }
    };
    exports.RequestClient = RequestClient;
    var HttpClient = class extends RequestClient {
      constructor(retry) {
        super(retry);
      }
      /**
       * Sends an HTTP request to a remote server. If the server responds with a successful response (2xx), the returned
       * promise resolves with an `RequestResponse`. If the server responds with an error (3xx, 4xx, 5xx), the promise
       * rejects with an `RequestResponseError`. In case of all other errors, the promise rejects with a `FirebaseAppError`.
       * If a request fails due to a low-level network error, the client transparently retries the request once before
       * rejecting the promise.
       *
       * If the request data is specified as an object, it will be serialized into a JSON string. The application/json
       * content-type header will also be automatically set in this case. For all other payload types, the content-type
       * header should be explicitly set by the caller. To send a JSON leaf value (e.g. "foo", 5), parse it into JSON,
       * and pass as a string or a Buffer along with the appropriate content-type header.
       *
       * @param config - HTTP request to be sent.
       * @returns A promise that resolves with the response details.
       */
      send(config) {
        return this.sendWithRetry(config);
      }
      /**
       * Sends an HTTP request. In the event of an error, retries the HTTP request according to the
       * `RetryConfig` set on the `HttpClient`.
       *
       * @param config - HTTP request to be sent.
       * @param retryAttempts - Number of retries performed up to now.
       * @returns A promise that resolves with the response details.
       */
      sendWithRetry(config, retryAttempts = 0) {
        return AsyncHttpCall.invoke(config).then((resp) => {
          return this.createRequestResponse(resp);
        }).catch((err) => {
          const [delayMillis, canRetry] = this.getRetryDelayMillis(retryAttempts, err);
          if (canRetry && this.retry && delayMillis <= this.retry.maxDelayInMillis) {
            return this.waitForRetry(delayMillis).then(() => {
              return this.sendWithRetry(config, retryAttempts + 1);
            });
          }
          if (err.response) {
            throw new RequestResponseError(this.createRequestResponse(err.response));
          }
          if (err.code === "ETIMEDOUT") {
            throw new error_1.FirebaseAppError(error_1.AppErrorCodes.NETWORK_TIMEOUT, `Error while making request: ${err.message}.`);
          }
          throw new error_1.FirebaseAppError(error_1.AppErrorCodes.NETWORK_ERROR, `Error while making request: ${err.message}. Error code: ${err.code}`);
        });
      }
    };
    exports.HttpClient = HttpClient;
    var Http2Client = class extends RequestClient {
      constructor(retry = defaultRetryConfig()) {
        super(retry);
      }
      /**
       * Sends an HTTP/2 request to a remote server. If the server responds with a successful response (2xx), the returned
       * promise resolves with an `RequestResponse`. If the server responds with an error (3xx, 4xx, 5xx), the promise
       * rejects with an `RequestResponseError`. In case of all other errors, the promise rejects with a `FirebaseAppError`.
       * If a request fails due to a low-level network error, the client transparently retries the request once before
       * rejecting the promise.
       *
       * If the request data is specified as an object, it will be serialized into a JSON string. The application/json
       * content-type header will also be automatically set in this case. For all other payload types, the content-type
       * header should be explicitly set by the caller. To send a JSON leaf value (e.g. "foo", 5), parse it into JSON,
       * and pass as a string or a Buffer along with the appropriate content-type header.
       *
       * @param config - HTTP/2 request to be sent.
       * @returns A promise that resolves with the response details.
       */
      send(config) {
        return this.sendWithRetry(config);
      }
      /**
       * Sends an HTTP/2 request. In the event of an error, retries the HTTP/2 request according to the
       * `RetryConfig` set on the `Http2Client`.
       *
       * @param config - HTTP/2 request to be sent.
       * @param retryAttempts - Number of retries performed up to now.
       * @returns A promise that resolves with the response details.
       */
      sendWithRetry(config, retryAttempts = 0) {
        return AsyncHttp2Call.invoke(config).then((resp) => {
          return this.createRequestResponse(resp);
        }).catch((err) => {
          const [delayMillis, canRetry] = this.getRetryDelayMillis(retryAttempts, err);
          if (canRetry && this.retry && delayMillis <= this.retry.maxDelayInMillis) {
            return this.waitForRetry(delayMillis).then(() => {
              return this.sendWithRetry(config, retryAttempts + 1);
            });
          }
          if (err.response) {
            throw new RequestResponseError(this.createRequestResponse(err.response));
          }
          if (err.code === "ETIMEDOUT") {
            throw new error_1.FirebaseAppError(error_1.AppErrorCodes.NETWORK_TIMEOUT, `Error while making request: ${err.message}.`);
          }
          throw new error_1.FirebaseAppError(error_1.AppErrorCodes.NETWORK_ERROR, `Error while making request: ${err.message}. Error code: ${err.code}`);
        });
      }
    };
    exports.Http2Client = Http2Client;
    function parseHttpResponse(response, config) {
      const responseText = validator.isBuffer(response) ? response.toString("utf-8") : response;
      const endOfHeaderPos = responseText.indexOf("\r\n\r\n");
      const headerLines = responseText.substring(0, endOfHeaderPos).split("\r\n");
      const statusLine = headerLines[0];
      const status = statusLine.trim().split(/\s/)[1];
      const headers = {};
      headerLines.slice(1).forEach((line) => {
        const colonPos = line.indexOf(":");
        const name = line.substring(0, colonPos).trim().toLowerCase();
        const value = line.substring(colonPos + 1).trim();
        headers[name] = value;
      });
      let data = responseText.substring(endOfHeaderPos + 4);
      if (data.endsWith("\n")) {
        data = data.slice(0, -1);
      }
      if (data.endsWith("\r")) {
        data = data.slice(0, -1);
      }
      const lowLevelResponse = {
        status: parseInt(status, 10),
        headers,
        data,
        config,
        request: null
      };
      if (!validator.isNumber(lowLevelResponse.status)) {
        throw new error_1.FirebaseAppError(error_1.AppErrorCodes.INTERNAL_ERROR, "Malformed HTTP status line.");
      }
      return new DefaultRequestResponse(lowLevelResponse);
    }
    exports.parseHttpResponse = parseHttpResponse;
    var AsyncRequestCall = class {
      constructor(configImpl) {
        this.configImpl = configImpl;
      }
      /**
       * Extracts multipart boundary from the HTTP header. The content-type header of a multipart
       * response has the form 'multipart/subtype; boundary=string'.
       *
       * If the content-type header does not exist, or does not start with
       * 'multipart/', then null will be returned.
       */
      getMultipartBoundary(headers) {
        const contentType = headers["content-type"];
        if (!contentType || !contentType.startsWith("multipart/")) {
          return null;
        }
        const segments = contentType.split(";");
        const emptyObject = {};
        const headerParams = segments.slice(1).map((segment) => segment.trim().split("=")).reduce((curr, params) => {
          if (params.length === 2) {
            const keyValuePair = {};
            keyValuePair[params[0]] = params[1];
            return Object.assign(curr, keyValuePair);
          }
          return curr;
        }, emptyObject);
        return headerParams.boundary;
      }
      handleMultipartResponse(response, respStream, boundary) {
        const busboy = __require("@fastify/busboy");
        const multipartParser = new busboy.Dicer({ boundary });
        const responseBuffer = [];
        multipartParser.on("part", (part) => {
          const tempBuffers = [];
          part.on("data", (partData) => {
            tempBuffers.push(partData);
          });
          part.on("end", () => {
            responseBuffer.push(Buffer.concat(tempBuffers));
          });
        });
        multipartParser.on("finish", () => {
          response.data = void 0;
          response.multipart = responseBuffer;
          this.finalizeResponse(response);
        });
        respStream.pipe(multipartParser);
      }
      handleRegularResponse(response, respStream) {
        const responseBuffer = [];
        respStream.on("data", (chunk) => {
          responseBuffer.push(chunk);
        });
        respStream.on("error", (err) => {
          const req = response.request;
          if (req && req.destroyed) {
            return;
          }
          this.enhanceAndReject(err, null, req);
        });
        respStream.on("end", () => {
          response.data = Buffer.concat(responseBuffer).toString();
          this.finalizeResponse(response);
        });
      }
      /**
       * Finalizes the current request call in-flight by either resolving or rejecting the associated
       * promise. In the event of an error, adds additional useful information to the returned error.
       */
      finalizeResponse(response) {
        if (response.status >= 200 && response.status < 300) {
          this.resolve(response);
        } else {
          this.rejectWithError("Request failed with status code " + response.status, null, response.request, response);
        }
      }
      /**
       * Creates a new error from the given message, and enhances it with other information available.
       * Then the promise associated with this request call is rejected with the resulting error.
       */
      rejectWithError(message, code, request, response) {
        const error = new Error(message);
        this.enhanceAndReject(error, code, request, response);
      }
      enhanceAndReject(error, code, request, response) {
        this.reject(this.enhanceError(error, code, request, response));
      }
      /**
       * Enhances the given error by adding more information to it. Specifically, the request config,
       * the underlying request and response will be attached to the error.
       */
      enhanceError(error, code, request, response) {
        error.config = this.configImpl;
        if (code) {
          error.code = code;
        }
        error.request = request;
        error.response = response;
        return error;
      }
    };
    var AsyncHttpCall = class _AsyncHttpCall extends AsyncRequestCall {
      /**
       * Sends an HTTP request based on the provided configuration.
       */
      static invoke(config) {
        return new _AsyncHttpCall(config).promise;
      }
      constructor(config) {
        const httpConfigImpl = new HttpRequestConfigImpl(config);
        super(httpConfigImpl);
        try {
          this.httpConfigImpl = httpConfigImpl;
          this.options = this.httpConfigImpl.buildRequestOptions();
          this.entity = this.httpConfigImpl.buildEntity(this.options.headers);
          this.promise = new Promise((resolve, reject) => {
            this.resolve = resolve;
            this.reject = reject;
            this.execute();
          });
        } catch (err) {
          this.promise = Promise.reject(this.enhanceError(err, null));
        }
      }
      execute() {
        const transport = this.options.protocol === "https:" ? https : http;
        const req = transport.request(this.options, (res) => {
          this.handleResponse(res, req);
        });
        req.on("error", (err) => {
          if (req.aborted) {
            return;
          }
          this.enhanceAndReject(err, null, req);
        });
        const timeout = this.httpConfigImpl.timeout;
        const timeoutCallback = () => {
          req.destroy();
          this.rejectWithError(`timeout of ${timeout}ms exceeded`, "ETIMEDOUT", req);
        };
        if (timeout) {
          req.setTimeout(timeout, timeoutCallback);
        }
        req.end(this.entity);
      }
      handleResponse(res, req) {
        if (req.aborted) {
          return;
        }
        if (!res.statusCode) {
          throw new error_1.FirebaseAppError(error_1.AppErrorCodes.INTERNAL_ERROR, "Expected a statusCode on the response from a ClientRequest");
        }
        const response = {
          status: res.statusCode,
          headers: res.headers,
          request: req,
          data: void 0,
          config: this.httpConfigImpl
        };
        const boundary = this.getMultipartBoundary(res.headers);
        const respStream = this.uncompressResponse(res);
        if (boundary) {
          this.handleMultipartResponse(response, respStream, boundary);
        } else {
          this.handleRegularResponse(response, respStream);
        }
      }
      uncompressResponse(res) {
        let respStream = res;
        const encodings = ["gzip", "compress", "deflate"];
        if (res.headers["content-encoding"] && encodings.indexOf(res.headers["content-encoding"]) !== -1) {
          const zlib = __require("zlib");
          respStream = respStream.pipe(zlib.createUnzip());
          delete res.headers["content-encoding"];
        }
        return respStream;
      }
    };
    var AsyncHttp2Call = class _AsyncHttp2Call extends AsyncRequestCall {
      /**
       * Sends an HTTP2 request based on the provided configuration.
       */
      static invoke(config) {
        return new _AsyncHttp2Call(config).promise;
      }
      constructor(config) {
        const http2ConfigImpl = new Http2RequestConfigImpl(config);
        super(http2ConfigImpl);
        try {
          this.http2ConfigImpl = http2ConfigImpl;
          this.options = this.http2ConfigImpl.buildRequestOptions();
          this.entity = this.http2ConfigImpl.buildEntity(this.options.headers);
          this.promise = new Promise((resolve, reject) => {
            this.resolve = resolve;
            this.reject = reject;
            this.execute();
          });
        } catch (err) {
          this.promise = Promise.reject(this.enhanceError(err, null));
        }
      }
      execute() {
        const req = this.http2ConfigImpl.http2SessionHandler.session.request({
          ":method": this.options.method,
          ":scheme": this.options.protocol,
          ":path": this.options.path,
          ...this.options.headers
        });
        req.on("response", (headers) => {
          this.handleHttp2Response(headers, req);
        });
        req.on("error", (err) => {
          if (req.aborted) {
            return;
          }
          this.enhanceAndReject(err, null, req);
        });
        const timeout = this.http2ConfigImpl.timeout;
        const timeoutCallback = () => {
          req.destroy();
          this.rejectWithError(`timeout of ${timeout}ms exceeded`, "ETIMEDOUT", req);
        };
        if (timeout) {
          req.setTimeout(timeout, timeoutCallback);
        }
        req.end(this.entity);
      }
      handleHttp2Response(headers, stream) {
        if (stream.aborted) {
          return;
        }
        if (!headers[":status"]) {
          throw new error_1.FirebaseAppError(error_1.AppErrorCodes.INTERNAL_ERROR, "Expected a statusCode on the response from a ClientRequest");
        }
        const response = {
          status: headers[":status"],
          headers,
          request: stream,
          data: void 0,
          config: this.http2ConfigImpl
        };
        const boundary = this.getMultipartBoundary(headers);
        const respStream = this.uncompressResponse(headers, stream);
        if (boundary) {
          this.handleMultipartResponse(response, respStream, boundary);
        } else {
          this.handleRegularResponse(response, respStream);
        }
      }
      uncompressResponse(headers, stream) {
        let respStream = stream;
        const encodings = ["gzip", "compress", "deflate"];
        if (headers["content-encoding"] && encodings.indexOf(headers["content-encoding"]) !== -1) {
          const zlib = __require("zlib");
          respStream = respStream.pipe(zlib.createUnzip());
          delete headers["content-encoding"];
        }
        return respStream;
      }
    };
    var BaseRequestConfigImpl = class {
      constructor(config) {
        this.config = config;
        this.config = config;
      }
      get method() {
        return this.config.method;
      }
      get url() {
        return this.config.url;
      }
      get headers() {
        return this.config.headers;
      }
      get data() {
        return this.config.data;
      }
      get timeout() {
        return this.config.timeout;
      }
      buildEntity(headers) {
        let data;
        if (!this.hasEntity() || !this.isEntityEnclosingRequest()) {
          return data;
        }
        if (validator.isBuffer(this.data)) {
          data = this.data;
        } else if (validator.isObject(this.data)) {
          data = Buffer.from(JSON.stringify(this.data), "utf-8");
          if (typeof headers["content-type"] === "undefined") {
            headers["content-type"] = "application/json;charset=utf-8";
          }
        } else if (validator.isString(this.data)) {
          data = Buffer.from(this.data, "utf-8");
        } else {
          throw new Error("Request data must be a string, a Buffer or a json serializable object");
        }
        headers["Content-Length"] = data.length.toString();
        return data;
      }
      buildUrl() {
        const fullUrl = this.urlWithProtocol();
        if (!this.hasEntity() || this.isEntityEnclosingRequest()) {
          return url.parse(fullUrl);
        }
        if (!validator.isObject(this.data)) {
          throw new Error(`${this.method} requests cannot have a body`);
        }
        const parsedUrl = new url.URL(fullUrl);
        const dataObj = this.data;
        for (const key in dataObj) {
          if (Object.prototype.hasOwnProperty.call(dataObj, key)) {
            parsedUrl.searchParams.append(key, dataObj[key]);
          }
        }
        return url.parse(parsedUrl.toString());
      }
      urlWithProtocol() {
        const fullUrl = this.url;
        if (fullUrl.startsWith("http://") || fullUrl.startsWith("https://")) {
          return fullUrl;
        }
        return `https://${fullUrl}`;
      }
      hasEntity() {
        return !!this.data;
      }
      isEntityEnclosingRequest() {
        return this.method !== "GET" && this.method !== "HEAD";
      }
    };
    var HttpRequestConfigImpl = class extends BaseRequestConfigImpl {
      constructor(httpConfig) {
        super(httpConfig);
        this.httpConfig = httpConfig;
      }
      get httpAgent() {
        return this.httpConfig.httpAgent;
      }
      buildRequestOptions() {
        const parsed = this.buildUrl();
        const protocol = parsed.protocol;
        let port = parsed.port;
        if (!port) {
          const isHttps = protocol === "https:";
          port = isHttps ? "443" : "80";
        }
        return {
          protocol,
          hostname: parsed.hostname,
          port,
          path: parsed.path,
          method: this.method,
          agent: this.httpAgent,
          headers: Object.assign({}, this.headers)
        };
      }
    };
    var Http2RequestConfigImpl = class extends BaseRequestConfigImpl {
      constructor(http2Config) {
        super(http2Config);
        this.http2Config = http2Config;
      }
      get http2SessionHandler() {
        return this.http2Config.http2SessionHandler;
      }
      buildRequestOptions() {
        const parsed = this.buildUrl();
        const protocol = parsed.protocol;
        return {
          protocol,
          path: parsed.path,
          method: this.method,
          headers: Object.assign({}, this.headers)
        };
      }
    };
    var AuthorizedHttpClient = class extends HttpClient {
      constructor(app) {
        super();
        this.app = app;
      }
      send(request) {
        return this.getToken().then((token) => {
          const requestCopy = Object.assign({}, request);
          requestCopy.headers = Object.assign({}, request.headers);
          const authHeader = "Authorization";
          requestCopy.headers[authHeader] = `Bearer ${token}`;
          if (!requestCopy.headers["x-goog-user-project"] && this.app.options.projectId) {
            requestCopy.headers["x-goog-user-project"] = this.app.options.projectId;
          }
          if (!requestCopy.httpAgent && this.app.options.httpAgent) {
            requestCopy.httpAgent = this.app.options.httpAgent;
          }
          return super.send(requestCopy);
        });
      }
      getToken() {
        return this.app.INTERNAL.getToken().then((accessTokenObj) => accessTokenObj.accessToken);
      }
    };
    exports.AuthorizedHttpClient = AuthorizedHttpClient;
    var AuthorizedHttp2Client = class extends Http2Client {
      constructor(app) {
        super();
        this.app = app;
      }
      send(request) {
        return this.getToken().then((token) => {
          const requestCopy = Object.assign({}, request);
          requestCopy.headers = Object.assign({}, request.headers);
          const authHeader = "Authorization";
          requestCopy.headers[authHeader] = `Bearer ${token}`;
          return super.send(requestCopy);
        });
      }
      getToken() {
        return this.app.INTERNAL.getToken().then((accessTokenObj) => accessTokenObj.accessToken);
      }
    };
    exports.AuthorizedHttp2Client = AuthorizedHttp2Client;
    var ApiSettings = class {
      constructor(endpoint, httpMethod = "POST") {
        this.endpoint = endpoint;
        this.httpMethod = httpMethod;
        this.setRequestValidator(null).setResponseValidator(null);
      }
      /** @returns The backend API endpoint. */
      getEndpoint() {
        return this.endpoint;
      }
      /** @returns The request HTTP method. */
      getHttpMethod() {
        return this.httpMethod;
      }
      /**
       * @param requestValidator - The request validator.
       * @returns The current API settings instance.
       */
      setRequestValidator(requestValidator) {
        const nullFunction = () => void 0;
        this.requestValidator = requestValidator || nullFunction;
        return this;
      }
      /** @returns The request validator. */
      getRequestValidator() {
        return this.requestValidator;
      }
      /**
       * @param responseValidator - The response validator.
       * @returns The current API settings instance.
       */
      setResponseValidator(responseValidator) {
        const nullFunction = () => void 0;
        this.responseValidator = responseValidator || nullFunction;
        return this;
      }
      /** @returns The response validator. */
      getResponseValidator() {
        return this.responseValidator;
      }
    };
    exports.ApiSettings = ApiSettings;
    var ExponentialBackoffPoller = class extends events_1.EventEmitter {
      constructor(initialPollingDelayMillis = 1e3, maxPollingDelayMillis = 1e4, masterTimeoutMillis = 6e4) {
        super();
        this.initialPollingDelayMillis = initialPollingDelayMillis;
        this.maxPollingDelayMillis = maxPollingDelayMillis;
        this.masterTimeoutMillis = masterTimeoutMillis;
        this.numTries = 0;
        this.completed = false;
      }
      /**
       * Poll the provided callback with exponential backoff.
       *
       * @param callback - The callback to be called for each poll. If the
       *     callback resolves to a falsey value, polling will continue. Otherwise, the truthy
       *     resolution will be used to resolve the promise returned by this method.
       * @returns A Promise which resolves to the truthy value returned by the provided
       *     callback when polling is complete.
       */
      poll(callback) {
        if (this.pollCallback) {
          throw new Error("poll() can only be called once per instance of ExponentialBackoffPoller");
        }
        this.pollCallback = callback;
        this.on("poll", this.repoll);
        this.masterTimer = setTimeout(() => {
          if (this.completed) {
            return;
          }
          this.markCompleted();
          this.reject(new Error("ExponentialBackoffPoller deadline exceeded - Master timeout reached"));
        }, this.masterTimeoutMillis);
        return new Promise((resolve, reject) => {
          this.resolve = resolve;
          this.reject = reject;
          this.repoll();
        });
      }
      repoll() {
        this.pollCallback().then((result) => {
          if (this.completed) {
            return;
          }
          if (!result) {
            this.repollTimer = setTimeout(() => this.emit("poll"), this.getPollingDelayMillis());
            this.numTries++;
            return;
          }
          this.markCompleted();
          this.resolve(result);
        }).catch((err) => {
          if (this.completed) {
            return;
          }
          this.markCompleted();
          this.reject(err);
        });
      }
      getPollingDelayMillis() {
        const increasedPollingDelay = Math.pow(2, this.numTries) * this.initialPollingDelayMillis;
        return Math.min(increasedPollingDelay, this.maxPollingDelayMillis);
      }
      markCompleted() {
        this.completed = true;
        if (this.masterTimer) {
          clearTimeout(this.masterTimer);
        }
        if (this.repollTimer) {
          clearTimeout(this.repollTimer);
        }
      }
    };
    exports.ExponentialBackoffPoller = ExponentialBackoffPoller;
    var Http2SessionHandler = class {
      constructor(url2) {
        this.http2Session = this.createSession(url2);
      }
      createSession(url2) {
        if (!this.http2Session || this.isClosed) {
          const opts = {
            // Set local max concurrent stream limit to respect backend limit
            peerMaxConcurrentStreams: 100,
            ALPNProtocols: ["h2"]
          };
          const http2Session = http2.connect(url2, opts);
          http2Session.on("goaway", (errorCode, _, opaqueData) => {
            throw new error_1.FirebaseAppError(error_1.AppErrorCodes.NETWORK_ERROR, `Error while making requests: GOAWAY - ${opaqueData.toString()}, Error code: ${errorCode}`);
          });
          http2Session.on("error", (error) => {
            throw new error_1.FirebaseAppError(error_1.AppErrorCodes.NETWORK_ERROR, `Error while making requests: ${error}`);
          });
          return http2Session;
        }
        return this.http2Session;
      }
      get session() {
        return this.http2Session;
      }
      get isClosed() {
        return this.http2Session.closed;
      }
      close() {
        this.http2Session.close();
      }
    };
    exports.Http2SessionHandler = Http2SessionHandler;
  }
});

// ../../app/node_modules/firebase-admin/lib/app/credential-internal.js
var require_credential_internal = __commonJS({
  "../../app/node_modules/firebase-admin/lib/app/credential-internal.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.getApplicationDefault = exports.isApplicationDefault = exports.ImpersonatedServiceAccountCredential = exports.RefreshTokenCredential = exports.ComputeEngineCredential = exports.ServiceAccountCredential = void 0;
    var fs = __require("fs");
    var os = __require("os");
    var path = __require("path");
    var error_1 = require_error();
    var api_request_1 = require_api_request();
    var util = require_validator();
    var GOOGLE_TOKEN_AUDIENCE = "https://accounts.google.com/o/oauth2/token";
    var GOOGLE_AUTH_TOKEN_HOST = "accounts.google.com";
    var GOOGLE_AUTH_TOKEN_PATH = "/o/oauth2/token";
    var GOOGLE_METADATA_SERVICE_HOST = "metadata.google.internal";
    var GOOGLE_METADATA_SERVICE_TOKEN_PATH = "/computeMetadata/v1/instance/service-accounts/default/token";
    var GOOGLE_METADATA_SERVICE_IDENTITY_PATH = "/computeMetadata/v1/instance/service-accounts/default/identity";
    var GOOGLE_METADATA_SERVICE_PROJECT_ID_PATH = "/computeMetadata/v1/project/project-id";
    var GOOGLE_METADATA_SERVICE_ACCOUNT_ID_PATH = "/computeMetadata/v1/instance/service-accounts/default/email";
    var configDir = (() => {
      const sys = os.platform();
      if (sys && sys.length >= 3 && sys.substring(0, 3).toLowerCase() === "win") {
        return process.env.APPDATA;
      }
      return process.env.HOME && path.resolve(process.env.HOME, ".config");
    })();
    var GCLOUD_CREDENTIAL_SUFFIX = "gcloud/application_default_credentials.json";
    var GCLOUD_CREDENTIAL_PATH = configDir && path.resolve(configDir, GCLOUD_CREDENTIAL_SUFFIX);
    var REFRESH_TOKEN_HOST = "www.googleapis.com";
    var REFRESH_TOKEN_PATH = "/oauth2/v4/token";
    var ONE_HOUR_IN_SECONDS = 60 * 60;
    var JWT_ALGORITHM = "RS256";
    var ServiceAccountCredential = class {
      /**
       * Creates a new ServiceAccountCredential from the given parameters.
       *
       * @param serviceAccountPathOrObject - Service account json object or path to a service account json file.
       * @param httpAgent - Optional http.Agent to use when calling the remote token server.
       * @param implicit - An optinal boolean indicating whether this credential was implicitly discovered from the
       *   environment, as opposed to being explicitly specified by the developer.
       *
       * @constructor
       */
      constructor(serviceAccountPathOrObject, httpAgent, implicit = false) {
        this.httpAgent = httpAgent;
        this.implicit = implicit;
        const serviceAccount = typeof serviceAccountPathOrObject === "string" ? ServiceAccount.fromPath(serviceAccountPathOrObject) : new ServiceAccount(serviceAccountPathOrObject);
        this.projectId = serviceAccount.projectId;
        this.privateKey = serviceAccount.privateKey;
        this.clientEmail = serviceAccount.clientEmail;
        this.httpClient = new api_request_1.HttpClient();
      }
      getAccessToken() {
        const token = this.createAuthJwt_();
        const postData = "grant_type=urn%3Aietf%3Aparams%3Aoauth%3Agrant-type%3Ajwt-bearer&assertion=" + token;
        const request = {
          method: "POST",
          url: `https://${GOOGLE_AUTH_TOKEN_HOST}${GOOGLE_AUTH_TOKEN_PATH}`,
          headers: {
            "Content-Type": "application/x-www-form-urlencoded"
          },
          data: postData,
          httpAgent: this.httpAgent
        };
        return requestAccessToken(this.httpClient, request);
      }
      // eslint-disable-next-line @typescript-eslint/naming-convention
      createAuthJwt_() {
        const claims = {
          scope: [
            "https://www.googleapis.com/auth/cloud-platform",
            "https://www.googleapis.com/auth/firebase.database",
            "https://www.googleapis.com/auth/firebase.messaging",
            "https://www.googleapis.com/auth/identitytoolkit",
            "https://www.googleapis.com/auth/userinfo.email"
          ].join(" ")
        };
        const jwt = __require("jsonwebtoken");
        return jwt.sign(claims, this.privateKey, {
          audience: GOOGLE_TOKEN_AUDIENCE,
          expiresIn: ONE_HOUR_IN_SECONDS,
          issuer: this.clientEmail,
          algorithm: JWT_ALGORITHM
        });
      }
    };
    exports.ServiceAccountCredential = ServiceAccountCredential;
    var ServiceAccount = class _ServiceAccount {
      static fromPath(filePath) {
        try {
          return new _ServiceAccount(JSON.parse(fs.readFileSync(filePath, "utf8")));
        } catch (error) {
          throw new error_1.FirebaseAppError(error_1.AppErrorCodes.INVALID_CREDENTIAL, "Failed to parse service account json file: " + error);
        }
      }
      constructor(json2) {
        if (!util.isNonNullObject(json2)) {
          throw new error_1.FirebaseAppError(error_1.AppErrorCodes.INVALID_CREDENTIAL, "Service account must be an object.");
        }
        copyAttr(this, json2, "projectId", "project_id");
        copyAttr(this, json2, "privateKey", "private_key");
        copyAttr(this, json2, "clientEmail", "client_email");
        let errorMessage;
        if (!util.isNonEmptyString(this.projectId)) {
          errorMessage = 'Service account object must contain a string "project_id" property.';
        } else if (!util.isNonEmptyString(this.privateKey)) {
          errorMessage = 'Service account object must contain a string "private_key" property.';
        } else if (!util.isNonEmptyString(this.clientEmail)) {
          errorMessage = 'Service account object must contain a string "client_email" property.';
        }
        if (typeof errorMessage !== "undefined") {
          throw new error_1.FirebaseAppError(error_1.AppErrorCodes.INVALID_CREDENTIAL, errorMessage);
        }
        const forge = __require("node-forge");
        try {
          forge.pki.privateKeyFromPem(this.privateKey);
        } catch (error) {
          throw new error_1.FirebaseAppError(error_1.AppErrorCodes.INVALID_CREDENTIAL, "Failed to parse private key: " + error);
        }
      }
    };
    var ComputeEngineCredential = class {
      constructor(httpAgent) {
        this.httpClient = new api_request_1.HttpClient();
        this.httpAgent = httpAgent;
      }
      getAccessToken() {
        const request = this.buildRequest(GOOGLE_METADATA_SERVICE_TOKEN_PATH);
        return requestAccessToken(this.httpClient, request);
      }
      /**
       * getIDToken returns a OIDC token from the compute metadata service
       * that can be used to make authenticated calls to audience
       * @param audience the URL the returned ID token will be used to call.
      */
      getIDToken(audience) {
        const request = this.buildRequest(`${GOOGLE_METADATA_SERVICE_IDENTITY_PATH}?audience=${audience}`);
        return requestIDToken(this.httpClient, request);
      }
      getProjectId() {
        if (this.projectId) {
          return Promise.resolve(this.projectId);
        }
        const request = this.buildRequest(GOOGLE_METADATA_SERVICE_PROJECT_ID_PATH);
        return this.httpClient.send(request).then((resp) => {
          this.projectId = resp.text;
          return this.projectId;
        }).catch((err) => {
          const detail = err instanceof api_request_1.RequestResponseError ? getDetailFromResponse(err.response) : err.message;
          throw new error_1.FirebaseAppError(error_1.AppErrorCodes.INVALID_CREDENTIAL, `Failed to determine project ID: ${detail}`);
        });
      }
      getServiceAccountEmail() {
        if (this.accountId) {
          return Promise.resolve(this.accountId);
        }
        const request = this.buildRequest(GOOGLE_METADATA_SERVICE_ACCOUNT_ID_PATH);
        return this.httpClient.send(request).then((resp) => {
          this.accountId = resp.text;
          return this.accountId;
        }).catch((err) => {
          const detail = err instanceof api_request_1.RequestResponseError ? getDetailFromResponse(err.response) : err.message;
          throw new error_1.FirebaseAppError(error_1.AppErrorCodes.INVALID_CREDENTIAL, `Failed to determine service account email: ${detail}`);
        });
      }
      buildRequest(urlPath) {
        return {
          method: "GET",
          url: `http://${GOOGLE_METADATA_SERVICE_HOST}${urlPath}`,
          headers: {
            "Metadata-Flavor": "Google"
          },
          httpAgent: this.httpAgent
        };
      }
    };
    exports.ComputeEngineCredential = ComputeEngineCredential;
    var RefreshTokenCredential = class {
      /**
       * Creates a new RefreshTokenCredential from the given parameters.
       *
       * @param refreshTokenPathOrObject - Refresh token json object or path to a refresh token
       *   (user credentials) json file.
       * @param httpAgent - Optional http.Agent to use when calling the remote token server.
       * @param implicit - An optinal boolean indicating whether this credential was implicitly
       *   discovered from the environment, as opposed to being explicitly specified by the developer.
       *
       * @constructor
       */
      constructor(refreshTokenPathOrObject, httpAgent, implicit = false) {
        this.httpAgent = httpAgent;
        this.implicit = implicit;
        this.refreshToken = typeof refreshTokenPathOrObject === "string" ? RefreshToken.fromPath(refreshTokenPathOrObject) : new RefreshToken(refreshTokenPathOrObject);
        this.httpClient = new api_request_1.HttpClient();
      }
      getAccessToken() {
        const postData = "client_id=" + this.refreshToken.clientId + "&client_secret=" + this.refreshToken.clientSecret + "&refresh_token=" + this.refreshToken.refreshToken + "&grant_type=refresh_token";
        const request = {
          method: "POST",
          url: `https://${REFRESH_TOKEN_HOST}${REFRESH_TOKEN_PATH}`,
          headers: {
            "Content-Type": "application/x-www-form-urlencoded"
          },
          data: postData,
          httpAgent: this.httpAgent
        };
        return requestAccessToken(this.httpClient, request);
      }
    };
    exports.RefreshTokenCredential = RefreshTokenCredential;
    var RefreshToken = class _RefreshToken {
      /*
       * Tries to load a RefreshToken from a path. Throws if the path doesn't exist or the
       * data at the path is invalid.
       */
      static fromPath(filePath) {
        try {
          return new _RefreshToken(JSON.parse(fs.readFileSync(filePath, "utf8")));
        } catch (error) {
          throw new error_1.FirebaseAppError(error_1.AppErrorCodes.INVALID_CREDENTIAL, "Failed to parse refresh token file: " + error);
        }
      }
      constructor(json2) {
        copyAttr(this, json2, "clientId", "client_id");
        copyAttr(this, json2, "clientSecret", "client_secret");
        copyAttr(this, json2, "refreshToken", "refresh_token");
        copyAttr(this, json2, "type", "type");
        let errorMessage;
        if (!util.isNonEmptyString(this.clientId)) {
          errorMessage = 'Refresh token must contain a "client_id" property.';
        } else if (!util.isNonEmptyString(this.clientSecret)) {
          errorMessage = 'Refresh token must contain a "client_secret" property.';
        } else if (!util.isNonEmptyString(this.refreshToken)) {
          errorMessage = 'Refresh token must contain a "refresh_token" property.';
        } else if (!util.isNonEmptyString(this.type)) {
          errorMessage = 'Refresh token must contain a "type" property.';
        }
        if (typeof errorMessage !== "undefined") {
          throw new error_1.FirebaseAppError(error_1.AppErrorCodes.INVALID_CREDENTIAL, errorMessage);
        }
      }
    };
    var ImpersonatedServiceAccountCredential = class {
      /**
       * Creates a new ImpersonatedServiceAccountCredential from the given parameters.
       *
       * @param impersonatedServiceAccountPathOrObject - Impersonated Service account json object or
       * path to a service account json file.
       * @param httpAgent - Optional http.Agent to use when calling the remote token server.
       * @param implicit - An optional boolean indicating whether this credential was implicitly
       *   discovered from the environment, as opposed to being explicitly specified by the developer.
       *
       * @constructor
       */
      constructor(impersonatedServiceAccountPathOrObject, httpAgent, implicit = false) {
        this.httpAgent = httpAgent;
        this.implicit = implicit;
        this.impersonatedServiceAccount = typeof impersonatedServiceAccountPathOrObject === "string" ? ImpersonatedServiceAccount.fromPath(impersonatedServiceAccountPathOrObject) : new ImpersonatedServiceAccount(impersonatedServiceAccountPathOrObject);
        this.httpClient = new api_request_1.HttpClient();
      }
      getAccessToken() {
        const postData = "client_id=" + this.impersonatedServiceAccount.clientId + "&client_secret=" + this.impersonatedServiceAccount.clientSecret + "&refresh_token=" + this.impersonatedServiceAccount.refreshToken + "&grant_type=refresh_token";
        const request = {
          method: "POST",
          url: `https://${REFRESH_TOKEN_HOST}${REFRESH_TOKEN_PATH}`,
          headers: {
            "Content-Type": "application/x-www-form-urlencoded"
          },
          data: postData,
          httpAgent: this.httpAgent
        };
        return requestAccessToken(this.httpClient, request);
      }
    };
    exports.ImpersonatedServiceAccountCredential = ImpersonatedServiceAccountCredential;
    var ImpersonatedServiceAccount = class _ImpersonatedServiceAccount {
      /*
       * Tries to load a ImpersonatedServiceAccount from a path. Throws if the path doesn't exist or the
       * data at the path is invalid.
       */
      static fromPath(filePath) {
        try {
          return new _ImpersonatedServiceAccount(JSON.parse(fs.readFileSync(filePath, "utf8")));
        } catch (error) {
          throw new error_1.FirebaseAppError(error_1.AppErrorCodes.INVALID_CREDENTIAL, "Failed to parse impersonated service account file: " + error);
        }
      }
      constructor(json2) {
        const sourceCredentials = json2["source_credentials"];
        if (sourceCredentials) {
          copyAttr(this, sourceCredentials, "clientId", "client_id");
          copyAttr(this, sourceCredentials, "clientSecret", "client_secret");
          copyAttr(this, sourceCredentials, "refreshToken", "refresh_token");
          copyAttr(this, sourceCredentials, "type", "type");
        }
        let errorMessage;
        if (!util.isNonEmptyString(this.clientId)) {
          errorMessage = 'Impersonated Service Account must contain a "source_credentials.client_id" property.';
        } else if (!util.isNonEmptyString(this.clientSecret)) {
          errorMessage = 'Impersonated Service Account must contain a "source_credentials.client_secret" property.';
        } else if (!util.isNonEmptyString(this.refreshToken)) {
          errorMessage = 'Impersonated Service Account must contain a "source_credentials.refresh_token" property.';
        } else if (!util.isNonEmptyString(this.type)) {
          errorMessage = 'Impersonated Service Account must contain a "source_credentials.type" property.';
        }
        if (typeof errorMessage !== "undefined") {
          throw new error_1.FirebaseAppError(error_1.AppErrorCodes.INVALID_CREDENTIAL, errorMessage);
        }
      }
    };
    function isApplicationDefault(credential) {
      return credential instanceof ComputeEngineCredential || credential instanceof ServiceAccountCredential && credential.implicit || credential instanceof RefreshTokenCredential && credential.implicit || credential instanceof ImpersonatedServiceAccountCredential && credential.implicit;
    }
    exports.isApplicationDefault = isApplicationDefault;
    function getApplicationDefault(httpAgent) {
      if (process.env.GOOGLE_APPLICATION_CREDENTIALS) {
        return credentialFromFile(process.env.GOOGLE_APPLICATION_CREDENTIALS, httpAgent, false);
      }
      if (GCLOUD_CREDENTIAL_PATH) {
        const credential = credentialFromFile(GCLOUD_CREDENTIAL_PATH, httpAgent, true);
        if (credential)
          return credential;
      }
      return new ComputeEngineCredential(httpAgent);
    }
    exports.getApplicationDefault = getApplicationDefault;
    function copyAttr(to, from, key, alt) {
      const tmp = from[key] || from[alt];
      if (typeof tmp !== "undefined") {
        to[key] = tmp;
      }
    }
    function requestAccessToken(client, request) {
      return client.send(request).then((resp) => {
        const json2 = resp.data;
        if (!json2.access_token || !json2.expires_in) {
          throw new error_1.FirebaseAppError(error_1.AppErrorCodes.INVALID_CREDENTIAL, `Unexpected response while fetching access token: ${JSON.stringify(json2)}`);
        }
        return json2;
      }).catch((err) => {
        throw new error_1.FirebaseAppError(error_1.AppErrorCodes.INVALID_CREDENTIAL, getErrorMessage(err));
      });
    }
    function requestIDToken(client, request) {
      return client.send(request).then((resp) => {
        if (!resp.text) {
          throw new error_1.FirebaseAppError(error_1.AppErrorCodes.INVALID_CREDENTIAL, "Unexpected response while fetching id token: response.text is undefined");
        }
        return resp.text;
      }).catch((err) => {
        throw new error_1.FirebaseAppError(error_1.AppErrorCodes.INVALID_CREDENTIAL, getErrorMessage(err));
      });
    }
    function getErrorMessage(err) {
      const detail = err instanceof api_request_1.RequestResponseError ? getDetailFromResponse(err.response) : err.message;
      return `Error fetching access token: ${detail}`;
    }
    function getDetailFromResponse(response) {
      if (response.isJson() && response.data.error) {
        const json2 = response.data;
        let detail = json2.error;
        if (json2.error_description) {
          detail += " (" + json2.error_description + ")";
        }
        return detail;
      }
      return response.text || "Missing error payload";
    }
    function credentialFromFile(filePath, httpAgent, ignoreMissing) {
      const credentialsFile = readCredentialFile(filePath, ignoreMissing);
      if (typeof credentialsFile !== "object" || credentialsFile === null) {
        if (ignoreMissing) {
          return null;
        }
        throw new error_1.FirebaseAppError(error_1.AppErrorCodes.INVALID_CREDENTIAL, "Failed to parse contents of the credentials file as an object");
      }
      if (credentialsFile.type === "service_account") {
        return new ServiceAccountCredential(credentialsFile, httpAgent, true);
      }
      if (credentialsFile.type === "authorized_user") {
        return new RefreshTokenCredential(credentialsFile, httpAgent, true);
      }
      if (credentialsFile.type === "impersonated_service_account") {
        return new ImpersonatedServiceAccountCredential(credentialsFile, httpAgent, true);
      }
      throw new error_1.FirebaseAppError(error_1.AppErrorCodes.INVALID_CREDENTIAL, "Invalid contents in the credentials file");
    }
    function readCredentialFile(filePath, ignoreMissing) {
      let fileText;
      try {
        fileText = fs.readFileSync(filePath, "utf8");
      } catch (error) {
        if (ignoreMissing) {
          return null;
        }
        throw new error_1.FirebaseAppError(error_1.AppErrorCodes.INVALID_CREDENTIAL, `Failed to read credentials from file ${filePath}: ` + error);
      }
      try {
        return JSON.parse(fileText);
      } catch (error) {
        throw new error_1.FirebaseAppError(error_1.AppErrorCodes.INVALID_CREDENTIAL, "Failed to parse contents of the credentials file as an object: " + error);
      }
    }
  }
});

// ../../app/node_modules/firebase-admin/package.json
var require_package = __commonJS({
  "../../app/node_modules/firebase-admin/package.json"(exports, module) {
    module.exports = {
      name: "firebase-admin",
      version: "12.7.0",
      description: "Firebase admin SDK for Node.js",
      author: "Firebase <firebase-support@google.com> (https://firebase.google.com/)",
      license: "Apache-2.0",
      homepage: "https://firebase.google.com/",
      engines: {
        node: ">=14"
      },
      scripts: {
        build: "gulp build",
        "build:tests": "gulp compile_test",
        prepare: "npm run build && npm run esm-wrap",
        lint: "run-p lint:src lint:test",
        test: "run-s lint test:unit",
        integration: "run-s build test:integration",
        "test:unit": "mocha test/unit/*.spec.ts --require ts-node/register",
        "test:integration": "mocha test/integration/*.ts --slow 5000 --timeout 20000 --require ts-node/register",
        "test:coverage": "nyc npm run test:unit",
        "lint:src": "eslint src/ --ext .ts",
        "lint:test": "eslint test/ --ext .ts",
        apidocs: "run-s api-extractor:local api-documenter",
        "api-extractor": "node generate-reports.js",
        "api-extractor:local": "npm run build && node generate-reports.js --local",
        "esm-wrap": "node generate-esm-wrapper.js",
        "api-documenter": "run-s api-documenter:markdown api-documenter:toc api-documenter:post",
        "api-documenter:markdown": "api-documenter-fire markdown --input temp --output docgen/markdown -s --project admin",
        "api-documenter:toc": "api-documenter-fire toc --input temp --output docgen/markdown -p /docs/reference/admin/node -s",
        "api-documenter:post": "node docgen/post-process.js"
      },
      nyc: {
        extension: [
          ".ts"
        ],
        include: [
          "src"
        ],
        exclude: [
          "**/*.d.ts"
        ],
        all: true
      },
      keywords: [
        "admin",
        "database",
        "Firebase",
        "realtime",
        "authentication"
      ],
      repository: {
        type: "git",
        url: "https://github.com/firebase/firebase-admin-node"
      },
      main: "lib/index.js",
      files: [
        "lib/",
        "LICENSE",
        "README.md",
        "package.json"
      ],
      types: "./lib/index.d.ts",
      typesVersions: {
        "*": {
          app: [
            "lib/app"
          ],
          "app-check": [
            "lib/app-check"
          ],
          auth: [
            "lib/auth"
          ],
          eventarc: [
            "lib/eventarc"
          ],
          extensions: [
            "lib/extensions"
          ],
          database: [
            "lib/database"
          ],
          "data-connect": [
            "lib/data-connect"
          ],
          firestore: [
            "lib/firestore"
          ],
          functions: [
            "lib/functions"
          ],
          installations: [
            "lib/installations"
          ],
          "instance-id": [
            "lib/instance-id"
          ],
          "machine-learning": [
            "lib/machine-learning"
          ],
          messaging: [
            "lib/messaging"
          ],
          "project-management": [
            "lib/project-management"
          ],
          "remote-config": [
            "lib/remote-config"
          ],
          "security-rules": [
            "lib/security-rules"
          ],
          storage: [
            "lib/storage"
          ]
        }
      },
      exports: {
        ".": "./lib/index.js",
        "./app": {
          types: "./lib/app/index.d.ts",
          require: "./lib/app/index.js",
          import: "./lib/esm/app/index.js"
        },
        "./app-check": {
          types: "./lib/app-check/index.d.ts",
          require: "./lib/app-check/index.js",
          import: "./lib/esm/app-check/index.js"
        },
        "./auth": {
          types: "./lib/auth/index.d.ts",
          require: "./lib/auth/index.js",
          import: "./lib/esm/auth/index.js"
        },
        "./database": {
          types: "./lib/database/index.d.ts",
          require: "./lib/database/index.js",
          import: "./lib/esm/database/index.js"
        },
        "./data-connect": {
          types: "./lib/data-connect/index.d.ts",
          require: "./lib/data-connect/index.js",
          import: "./lib/esm/data-connect/index.js"
        },
        "./eventarc": {
          types: "./lib/eventarc/index.d.ts",
          require: "./lib/eventarc/index.js",
          import: "./lib/esm/eventarc/index.js"
        },
        "./extensions": {
          types: "./lib/extensions/index.d.ts",
          require: "./lib/extensions/index.js",
          import: "./lib/esm/extensions/index.js"
        },
        "./firestore": {
          types: "./lib/firestore/index.d.ts",
          require: "./lib/firestore/index.js",
          import: "./lib/esm/firestore/index.js"
        },
        "./functions": {
          types: "./lib/functions/index.d.ts",
          require: "./lib/functions/index.js",
          import: "./lib/esm/functions/index.js"
        },
        "./installations": {
          types: "./lib/installations/index.d.ts",
          require: "./lib/installations/index.js",
          import: "./lib/esm/installations/index.js"
        },
        "./instance-id": {
          types: "./lib/instance-id/index.d.ts",
          require: "./lib/instance-id/index.js",
          import: "./lib/esm/instance-id/index.js"
        },
        "./machine-learning": {
          types: "./lib/machine-learning/index.d.ts",
          require: "./lib/machine-learning/index.js",
          import: "./lib/esm/machine-learning/index.js"
        },
        "./messaging": {
          types: "./lib/messaging/index.d.ts",
          require: "./lib/messaging/index.js",
          import: "./lib/esm/messaging/index.js"
        },
        "./project-management": {
          types: "./lib/project-management/index.d.ts",
          require: "./lib/project-management/index.js",
          import: "./lib/esm/project-management/index.js"
        },
        "./remote-config": {
          types: "./lib/remote-config/index.d.ts",
          require: "./lib/remote-config/index.js",
          import: "./lib/esm/remote-config/index.js"
        },
        "./security-rules": {
          types: "./lib/security-rules/index.d.ts",
          require: "./lib/security-rules/index.js",
          import: "./lib/esm/security-rules/index.js"
        },
        "./storage": {
          types: "./lib/storage/index.d.ts",
          require: "./lib/storage/index.js",
          import: "./lib/esm/storage/index.js"
        }
      },
      dependencies: {
        "@fastify/busboy": "^3.0.0",
        "@firebase/database-compat": "1.0.8",
        "@firebase/database-types": "1.0.5",
        "@types/node": "^22.0.1",
        "farmhash-modern": "^1.1.0",
        jsonwebtoken: "^9.0.0",
        "jwks-rsa": "^3.1.0",
        "node-forge": "^1.3.1",
        uuid: "^10.0.0"
      },
      optionalDependencies: {
        "@google-cloud/firestore": "^7.7.0",
        "@google-cloud/storage": "^7.7.0"
      },
      devDependencies: {
        "@firebase/api-documenter": "^0.4.0",
        "@firebase/app-compat": "^0.2.1",
        "@firebase/auth-compat": "^0.4.1",
        "@firebase/auth-types": "^0.12.0",
        "@microsoft/api-extractor": "^7.11.2",
        "@types/bcrypt": "^5.0.0",
        "@types/chai": "^4.0.0",
        "@types/chai-as-promised": "^7.1.0",
        "@types/firebase-token-generator": "^2.0.28",
        "@types/jsonwebtoken": "8.5.1",
        "@types/lodash": "^4.14.104",
        "@types/minimist": "^1.2.2",
        "@types/mocha": "^10.0.0",
        "@types/nock": "^11.1.0",
        "@types/request": "^2.47.0",
        "@types/request-promise": "^4.1.41",
        "@types/sinon": "^17.0.2",
        "@types/sinon-chai": "^3.0.0",
        "@types/uuid": "^10.0.0",
        "@typescript-eslint/eslint-plugin": "^5.62.0",
        "@typescript-eslint/parser": "^5.62.0",
        bcrypt: "^5.0.0",
        chai: "^4.2.0",
        "chai-as-promised": "^7.0.0",
        "chai-exclude": "^2.1.0",
        chalk: "^4.1.1",
        "child-process-promise": "^2.2.1",
        del: "^6.0.0",
        eslint: "^8.12.0",
        "firebase-token-generator": "^2.0.0",
        gulp: "^5.0.0",
        "gulp-filter": "^7.0.0",
        "gulp-header": "^2.0.9",
        "gulp-typescript": "^5.0.1",
        "http-message-parser": "^0.0.34",
        lodash: "^4.17.15",
        minimist: "^1.2.6",
        mocha: "^10.0.0",
        mz: "^2.7.0",
        nock: "^13.0.0",
        "npm-run-all": "^4.1.5",
        nyc: "^17.0.0",
        request: "^2.75.0",
        "request-promise": "^4.1.1",
        "run-sequence": "^2.2.1",
        sinon: "^18.0.0",
        "sinon-chai": "^3.0.0",
        "ts-node": "^10.2.0",
        typescript: "5.1.6",
        yargs: "^17.0.1"
      }
    };
  }
});

// ../../app/node_modules/firebase-admin/lib/utils/index.js
var require_utils = __commonJS({
  "../../app/node_modules/firebase-admin/lib/utils/index.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.parseResourceName = exports.transformMillisecondsToSecondsString = exports.generateUpdateMask = exports.formatString = exports.toWebSafeBase64 = exports.findServiceAccountEmail = exports.getExplicitServiceAccountEmail = exports.findProjectId = exports.getExplicitProjectId = exports.addReadonlyGetter = exports.renameProperties = exports.getSdkVersion = void 0;
    var credential_internal_1 = require_credential_internal();
    var validator = require_validator();
    var sdkVersion;
    function getSdkVersion() {
      if (!sdkVersion) {
        const { version } = require_package();
        sdkVersion = version;
      }
      return sdkVersion;
    }
    exports.getSdkVersion = getSdkVersion;
    function renameProperties(obj, keyMap) {
      Object.keys(keyMap).forEach((oldKey) => {
        if (oldKey in obj) {
          const newKey = keyMap[oldKey];
          obj[newKey] = obj[oldKey];
          delete obj[oldKey];
        }
      });
    }
    exports.renameProperties = renameProperties;
    function addReadonlyGetter(obj, prop, value) {
      Object.defineProperty(obj, prop, {
        value,
        // Make this property read-only.
        writable: false,
        // Include this property during enumeration of obj's properties.
        enumerable: true
      });
    }
    exports.addReadonlyGetter = addReadonlyGetter;
    function getExplicitProjectId(app) {
      const options = app.options;
      if (validator.isNonEmptyString(options.projectId)) {
        return options.projectId;
      }
      const credential = app.options.credential;
      if (credential instanceof credential_internal_1.ServiceAccountCredential) {
        return credential.projectId;
      }
      const projectId = process.env.GOOGLE_CLOUD_PROJECT || process.env.GCLOUD_PROJECT;
      if (validator.isNonEmptyString(projectId)) {
        return projectId;
      }
      return null;
    }
    exports.getExplicitProjectId = getExplicitProjectId;
    function findProjectId(app) {
      const projectId = getExplicitProjectId(app);
      if (projectId) {
        return Promise.resolve(projectId);
      }
      const credential = app.options.credential;
      if (credential instanceof credential_internal_1.ComputeEngineCredential) {
        return credential.getProjectId();
      }
      return Promise.resolve(null);
    }
    exports.findProjectId = findProjectId;
    function getExplicitServiceAccountEmail(app) {
      const options = app.options;
      if (validator.isNonEmptyString(options.serviceAccountId)) {
        return options.serviceAccountId;
      }
      const credential = app.options.credential;
      if (credential instanceof credential_internal_1.ServiceAccountCredential) {
        return credential.clientEmail;
      }
      return null;
    }
    exports.getExplicitServiceAccountEmail = getExplicitServiceAccountEmail;
    function findServiceAccountEmail(app) {
      const accountId = getExplicitServiceAccountEmail(app);
      if (accountId) {
        return Promise.resolve(accountId);
      }
      const credential = app.options.credential;
      if (credential instanceof credential_internal_1.ComputeEngineCredential) {
        return credential.getServiceAccountEmail();
      }
      return Promise.resolve(null);
    }
    exports.findServiceAccountEmail = findServiceAccountEmail;
    function toWebSafeBase64(data) {
      return data.toString("base64").replace(/\//g, "_").replace(/\+/g, "-");
    }
    exports.toWebSafeBase64 = toWebSafeBase64;
    function formatString(str, params) {
      let formatted = str;
      Object.keys(params || {}).forEach((key) => {
        formatted = formatted.replace(new RegExp("{" + key + "}", "g"), params[key]);
      });
      return formatted;
    }
    exports.formatString = formatString;
    function generateUpdateMask(obj, terminalPaths = [], root = "") {
      const updateMask = [];
      if (!validator.isNonNullObject(obj)) {
        return updateMask;
      }
      for (const key in obj) {
        if (typeof obj[key] !== "undefined") {
          const nextPath = root ? `${root}.${key}` : key;
          if (terminalPaths.indexOf(nextPath) !== -1) {
            updateMask.push(key);
          } else {
            const maskList = generateUpdateMask(obj[key], terminalPaths, nextPath);
            if (maskList.length > 0) {
              maskList.forEach((mask) => {
                updateMask.push(`${key}.${mask}`);
              });
            } else {
              updateMask.push(key);
            }
          }
        }
      }
      return updateMask;
    }
    exports.generateUpdateMask = generateUpdateMask;
    function transformMillisecondsToSecondsString(milliseconds) {
      let duration;
      const seconds = Math.floor(milliseconds / 1e3);
      const nanos = Math.floor((milliseconds - seconds * 1e3) * 1e6);
      if (nanos > 0) {
        let nanoString = nanos.toString();
        while (nanoString.length < 9) {
          nanoString = "0" + nanoString;
        }
        duration = `${seconds}.${nanoString}s`;
      } else {
        duration = `${seconds}s`;
      }
      return duration;
    }
    exports.transformMillisecondsToSecondsString = transformMillisecondsToSecondsString;
    function parseResourceName(resourceName, resourceIdKey) {
      if (!resourceName.includes("/")) {
        return { resourceId: resourceName };
      }
      const CHANNEL_NAME_REGEX = new RegExp(`^(projects/([^/]+)/)?locations/([^/]+)/${resourceIdKey}/([^/]+)$`);
      const match = CHANNEL_NAME_REGEX.exec(resourceName);
      if (match === null) {
        throw new Error("Invalid resource name format.");
      }
      const projectId = match[2];
      const locationId = match[3];
      const resourceId = match[4];
      return { projectId, locationId, resourceId };
    }
    exports.parseResourceName = parseResourceName;
  }
});

// ../../app/node_modules/firebase-admin/lib/app/firebase-app.js
var require_firebase_app = __commonJS({
  "../../app/node_modules/firebase-admin/lib/app/firebase-app.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.FirebaseApp = exports.FirebaseAppInternals = void 0;
    var credential_internal_1 = require_credential_internal();
    var validator = require_validator();
    var deep_copy_1 = require_deep_copy();
    var error_1 = require_error();
    var TOKEN_EXPIRY_THRESHOLD_MILLIS = 5 * 60 * 1e3;
    var FirebaseAppInternals = class {
      // eslint-disable-next-line @typescript-eslint/naming-convention
      constructor(credential_) {
        this.credential_ = credential_;
        this.tokenListeners_ = [];
        this.isRefreshing = false;
      }
      getToken(forceRefresh = false) {
        if (forceRefresh || this.shouldRefresh()) {
          this.promiseToCachedToken_ = this.refreshToken();
        }
        return this.promiseToCachedToken_;
      }
      getCachedToken() {
        return this.cachedToken_ || null;
      }
      refreshToken() {
        this.isRefreshing = true;
        return Promise.resolve(this.credential_.getAccessToken()).then((result) => {
          if (!validator.isNonNullObject(result) || typeof result.expires_in !== "number" || typeof result.access_token !== "string") {
            throw new error_1.FirebaseAppError(error_1.AppErrorCodes.INVALID_CREDENTIAL, `Invalid access token generated: "${JSON.stringify(result)}". Valid access tokens must be an object with the "expires_in" (number) and "access_token" (string) properties.`);
          }
          const token = {
            accessToken: result.access_token,
            expirationTime: Date.now() + result.expires_in * 1e3
          };
          if (!this.cachedToken_ || this.cachedToken_.accessToken !== token.accessToken || this.cachedToken_.expirationTime !== token.expirationTime) {
            this.cachedToken_ = token;
            this.tokenListeners_.forEach((listener) => {
              listener(token.accessToken);
            });
          }
          return token;
        }).catch((error) => {
          let errorMessage = typeof error === "string" ? error : error.message;
          errorMessage = `Credential implementation provided to initializeApp() via the "credential" property failed to fetch a valid Google OAuth2 access token with the following error: "${errorMessage}".`;
          if (errorMessage.indexOf("invalid_grant") !== -1) {
            errorMessage += " There are two likely causes: (1) your server time is not properly synced or (2) your certificate key file has been revoked. To solve (1), re-sync the time on your server. To solve (2), make sure the key ID for your key file is still present at https://console.firebase.google.com/iam-admin/serviceaccounts/project. If not, generate a new key file at https://console.firebase.google.com/project/_/settings/serviceaccounts/adminsdk.";
          }
          throw new error_1.FirebaseAppError(error_1.AppErrorCodes.INVALID_CREDENTIAL, errorMessage);
        }).finally(() => {
          this.isRefreshing = false;
        });
      }
      shouldRefresh() {
        return (!this.cachedToken_ || this.cachedToken_.expirationTime - Date.now() <= TOKEN_EXPIRY_THRESHOLD_MILLIS) && !this.isRefreshing;
      }
      /**
       * Adds a listener that is called each time a token changes.
       *
       * @param listener - The listener that will be called with each new token.
       */
      addAuthTokenListener(listener) {
        this.tokenListeners_.push(listener);
        if (this.cachedToken_) {
          listener(this.cachedToken_.accessToken);
        }
      }
      /**
       * Removes a token listener.
       *
       * @param listener - The listener to remove.
       */
      removeAuthTokenListener(listener) {
        this.tokenListeners_ = this.tokenListeners_.filter((other) => other !== listener);
      }
    };
    exports.FirebaseAppInternals = FirebaseAppInternals;
    var FirebaseApp = class {
      constructor(options, name, appStore) {
        this.appStore = appStore;
        this.services_ = {};
        this.isDeleted_ = false;
        this.name_ = name;
        this.options_ = (0, deep_copy_1.deepCopy)(options);
        if (!validator.isNonNullObject(this.options_)) {
          throw new error_1.FirebaseAppError(error_1.AppErrorCodes.INVALID_APP_OPTIONS, `Invalid Firebase app options passed as the first argument to initializeApp() for the app named "${this.name_}". Options must be a non-null object.`);
        }
        const hasCredential = "credential" in this.options_;
        if (!hasCredential) {
          this.options_.credential = (0, credential_internal_1.getApplicationDefault)(this.options_.httpAgent);
        }
        const credential = this.options_.credential;
        if (typeof credential !== "object" || credential === null || typeof credential.getAccessToken !== "function") {
          throw new error_1.FirebaseAppError(error_1.AppErrorCodes.INVALID_APP_OPTIONS, `Invalid Firebase app options passed as the first argument to initializeApp() for the app named "${this.name_}". The "credential" property must be an object which implements the Credential interface.`);
        }
        this.INTERNAL = new FirebaseAppInternals(credential);
      }
      /**
       * Returns the name of the FirebaseApp instance.
       *
       * @returns The name of the FirebaseApp instance.
       */
      get name() {
        this.checkDestroyed_();
        return this.name_;
      }
      /**
       * Returns the options for the FirebaseApp instance.
       *
       * @returns The options for the FirebaseApp instance.
       */
      get options() {
        this.checkDestroyed_();
        return (0, deep_copy_1.deepCopy)(this.options_);
      }
      /**
       * @internal
       */
      getOrInitService(name, init) {
        return this.ensureService_(name, () => init(this));
      }
      /**
       * Deletes the FirebaseApp instance.
       *
       * @returns An empty Promise fulfilled once the FirebaseApp instance is deleted.
       */
      delete() {
        this.checkDestroyed_();
        this.appStore?.removeApp(this.name);
        return Promise.all(Object.keys(this.services_).map((serviceName) => {
          const service = this.services_[serviceName];
          if (isStateful(service)) {
            return service.delete();
          }
          return Promise.resolve();
        })).then(() => {
          this.services_ = {};
          this.isDeleted_ = true;
        });
      }
      // eslint-disable-next-line @typescript-eslint/naming-convention
      ensureService_(serviceName, initializer) {
        this.checkDestroyed_();
        if (!(serviceName in this.services_)) {
          this.services_[serviceName] = initializer();
        }
        return this.services_[serviceName];
      }
      /**
       * Throws an Error if the FirebaseApp instance has already been deleted.
       */
      // eslint-disable-next-line @typescript-eslint/naming-convention
      checkDestroyed_() {
        if (this.isDeleted_) {
          throw new error_1.FirebaseAppError(error_1.AppErrorCodes.APP_DELETED, `Firebase app named "${this.name_}" has already been deleted.`);
        }
      }
    };
    exports.FirebaseApp = FirebaseApp;
    function isStateful(service) {
      return typeof service.delete === "function";
    }
  }
});

// ../../app/node_modules/firebase-admin/lib/app/lifecycle.js
var require_lifecycle = __commonJS({
  "../../app/node_modules/firebase-admin/lib/app/lifecycle.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.FIREBASE_CONFIG_VAR = exports.deleteApp = exports.getApps = exports.getApp = exports.initializeApp = exports.defaultAppStore = exports.AppStore = void 0;
    var fs = __require("fs");
    var validator = require_validator();
    var error_1 = require_error();
    var credential_internal_1 = require_credential_internal();
    var firebase_app_1 = require_firebase_app();
    var DEFAULT_APP_NAME = "[DEFAULT]";
    var AppStore = class {
      constructor() {
        this.appStore = /* @__PURE__ */ new Map();
      }
      initializeApp(options, appName = DEFAULT_APP_NAME) {
        if (typeof options === "undefined") {
          options = loadOptionsFromEnvVar();
          options.credential = (0, credential_internal_1.getApplicationDefault)();
        }
        if (typeof appName !== "string" || appName === "") {
          throw new error_1.FirebaseAppError(error_1.AppErrorCodes.INVALID_APP_NAME, `Invalid Firebase app name "${appName}" provided. App name must be a non-empty string.`);
        } else if (this.appStore.has(appName)) {
          if (appName === DEFAULT_APP_NAME) {
            throw new error_1.FirebaseAppError(error_1.AppErrorCodes.DUPLICATE_APP, "The default Firebase app already exists. This means you called initializeApp() more than once without providing an app name as the second argument. In most cases you only need to call initializeApp() once. But if you do want to initialize multiple apps, pass a second argument to initializeApp() to give each app a unique name.");
          } else {
            throw new error_1.FirebaseAppError(error_1.AppErrorCodes.DUPLICATE_APP, `Firebase app named "${appName}" already exists. This means you called initializeApp() more than once with the same app name as the second argument. Make sure you provide a unique name every time you call initializeApp().`);
          }
        }
        const app = new firebase_app_1.FirebaseApp(options, appName, this);
        this.appStore.set(app.name, app);
        return app;
      }
      getApp(appName = DEFAULT_APP_NAME) {
        if (typeof appName !== "string" || appName === "") {
          throw new error_1.FirebaseAppError(error_1.AppErrorCodes.INVALID_APP_NAME, `Invalid Firebase app name "${appName}" provided. App name must be a non-empty string.`);
        } else if (!this.appStore.has(appName)) {
          let errorMessage = appName === DEFAULT_APP_NAME ? "The default Firebase app does not exist. " : `Firebase app named "${appName}" does not exist. `;
          errorMessage += "Make sure you call initializeApp() before using any of the Firebase services.";
          throw new error_1.FirebaseAppError(error_1.AppErrorCodes.NO_APP, errorMessage);
        }
        return this.appStore.get(appName);
      }
      getApps() {
        return Array.from(this.appStore.values());
      }
      deleteApp(app) {
        if (typeof app !== "object" || app === null || !("options" in app)) {
          throw new error_1.FirebaseAppError(error_1.AppErrorCodes.INVALID_ARGUMENT, "Invalid app argument.");
        }
        const existingApp = getApp(app.name);
        return existingApp.delete();
      }
      clearAllApps() {
        const promises = [];
        this.getApps().forEach((app) => {
          promises.push(this.deleteApp(app));
        });
        return Promise.all(promises).then();
      }
      /**
       * Removes the specified App instance from the store. This is currently called by the
       * {@link FirebaseApp.delete} method. Can be removed once the app deletion is handled
       * entirely by the {@link deleteApp} top-level function.
       */
      removeApp(appName) {
        this.appStore.delete(appName);
      }
    };
    exports.AppStore = AppStore;
    exports.defaultAppStore = new AppStore();
    function initializeApp2(options, appName = DEFAULT_APP_NAME) {
      return exports.defaultAppStore.initializeApp(options, appName);
    }
    exports.initializeApp = initializeApp2;
    function getApp(appName = DEFAULT_APP_NAME) {
      return exports.defaultAppStore.getApp(appName);
    }
    exports.getApp = getApp;
    function getApps2() {
      return exports.defaultAppStore.getApps();
    }
    exports.getApps = getApps2;
    function deleteApp(app) {
      return exports.defaultAppStore.deleteApp(app);
    }
    exports.deleteApp = deleteApp;
    exports.FIREBASE_CONFIG_VAR = "FIREBASE_CONFIG";
    function loadOptionsFromEnvVar() {
      const config = process.env[exports.FIREBASE_CONFIG_VAR];
      if (!validator.isNonEmptyString(config)) {
        return {};
      }
      try {
        const contents = config.startsWith("{") ? config : fs.readFileSync(config, "utf8");
        return JSON.parse(contents);
      } catch (error) {
        throw new error_1.FirebaseAppError(error_1.AppErrorCodes.INVALID_APP_OPTIONS, "Failed to parse app options file: " + error);
      }
    }
  }
});

// ../../app/node_modules/firebase-admin/lib/app/credential-factory.js
var require_credential_factory = __commonJS({
  "../../app/node_modules/firebase-admin/lib/app/credential-factory.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.clearGlobalAppDefaultCred = exports.refreshToken = exports.cert = exports.applicationDefault = void 0;
    var credential_internal_1 = require_credential_internal();
    var globalAppDefaultCred;
    var globalCertCreds = {};
    var globalRefreshTokenCreds = {};
    function applicationDefault(httpAgent) {
      if (typeof globalAppDefaultCred === "undefined") {
        globalAppDefaultCred = (0, credential_internal_1.getApplicationDefault)(httpAgent);
      }
      return globalAppDefaultCred;
    }
    exports.applicationDefault = applicationDefault;
    function cert2(serviceAccountPathOrObject, httpAgent) {
      const stringifiedServiceAccount = JSON.stringify(serviceAccountPathOrObject);
      if (!(stringifiedServiceAccount in globalCertCreds)) {
        globalCertCreds[stringifiedServiceAccount] = new credential_internal_1.ServiceAccountCredential(serviceAccountPathOrObject, httpAgent);
      }
      return globalCertCreds[stringifiedServiceAccount];
    }
    exports.cert = cert2;
    function refreshToken(refreshTokenPathOrObject, httpAgent) {
      const stringifiedRefreshToken = JSON.stringify(refreshTokenPathOrObject);
      if (!(stringifiedRefreshToken in globalRefreshTokenCreds)) {
        globalRefreshTokenCreds[stringifiedRefreshToken] = new credential_internal_1.RefreshTokenCredential(refreshTokenPathOrObject, httpAgent);
      }
      return globalRefreshTokenCreds[stringifiedRefreshToken];
    }
    exports.refreshToken = refreshToken;
    function clearGlobalAppDefaultCred() {
      globalAppDefaultCred = void 0;
    }
    exports.clearGlobalAppDefaultCred = clearGlobalAppDefaultCred;
  }
});

// ../../app/node_modules/firebase-admin/lib/app/index.js
var require_app = __commonJS({
  "../../app/node_modules/firebase-admin/lib/app/index.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.SDK_VERSION = exports.AppErrorCodes = exports.FirebaseAppError = exports.refreshToken = exports.cert = exports.applicationDefault = exports.deleteApp = exports.getApps = exports.getApp = exports.initializeApp = void 0;
    var utils_1 = require_utils();
    var lifecycle_1 = require_lifecycle();
    Object.defineProperty(exports, "initializeApp", { enumerable: true, get: function() {
      return lifecycle_1.initializeApp;
    } });
    Object.defineProperty(exports, "getApp", { enumerable: true, get: function() {
      return lifecycle_1.getApp;
    } });
    Object.defineProperty(exports, "getApps", { enumerable: true, get: function() {
      return lifecycle_1.getApps;
    } });
    Object.defineProperty(exports, "deleteApp", { enumerable: true, get: function() {
      return lifecycle_1.deleteApp;
    } });
    var credential_factory_1 = require_credential_factory();
    Object.defineProperty(exports, "applicationDefault", { enumerable: true, get: function() {
      return credential_factory_1.applicationDefault;
    } });
    Object.defineProperty(exports, "cert", { enumerable: true, get: function() {
      return credential_factory_1.cert;
    } });
    Object.defineProperty(exports, "refreshToken", { enumerable: true, get: function() {
      return credential_factory_1.refreshToken;
    } });
    var error_1 = require_error();
    Object.defineProperty(exports, "FirebaseAppError", { enumerable: true, get: function() {
      return error_1.FirebaseAppError;
    } });
    Object.defineProperty(exports, "AppErrorCodes", { enumerable: true, get: function() {
      return error_1.AppErrorCodes;
    } });
    exports.SDK_VERSION = (0, utils_1.getSdkVersion)();
  }
});

// ../../app/node_modules/firebase-admin/lib/app-check/app-check-api-client-internal.js
var require_app_check_api_client_internal = __commonJS({
  "../../app/node_modules/firebase-admin/lib/app-check/app-check-api-client-internal.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.FirebaseAppCheckError = exports.APP_CHECK_ERROR_CODE_MAPPING = exports.AppCheckApiClient = void 0;
    var api_request_1 = require_api_request();
    var error_1 = require_error();
    var utils = require_utils();
    var validator = require_validator();
    var FIREBASE_APP_CHECK_V1_API_URL_FORMAT = "https://firebaseappcheck.googleapis.com/v1/projects/{projectId}/apps/{appId}:exchangeCustomToken";
    var ONE_TIME_USE_TOKEN_VERIFICATION_URL_FORMAT = "https://firebaseappcheck.googleapis.com/v1beta/projects/{projectId}:verifyAppCheckToken";
    var FIREBASE_APP_CHECK_CONFIG_HEADERS = {
      "X-Firebase-Client": `fire-admin-node/${utils.getSdkVersion()}`
    };
    var AppCheckApiClient = class {
      constructor(app) {
        this.app = app;
        if (!validator.isNonNullObject(app) || !("options" in app)) {
          throw new FirebaseAppCheckError("invalid-argument", "First argument passed to admin.appCheck() must be a valid Firebase app instance.");
        }
        this.httpClient = new api_request_1.AuthorizedHttpClient(app);
      }
      /**
       * Exchange a signed custom token to App Check token
       *
       * @param customToken - The custom token to be exchanged.
       * @param appId - The mobile App ID.
       * @returns A promise that fulfills with a `AppCheckToken`.
       */
      exchangeToken(customToken, appId) {
        if (!validator.isNonEmptyString(appId)) {
          throw new FirebaseAppCheckError("invalid-argument", "`appId` must be a non-empty string.");
        }
        if (!validator.isNonEmptyString(customToken)) {
          throw new FirebaseAppCheckError("invalid-argument", "`customToken` must be a non-empty string.");
        }
        return this.getUrl(appId).then((url) => {
          const request = {
            method: "POST",
            url,
            headers: FIREBASE_APP_CHECK_CONFIG_HEADERS,
            data: { customToken }
          };
          return this.httpClient.send(request);
        }).then((resp) => {
          return this.toAppCheckToken(resp);
        }).catch((err) => {
          throw this.toFirebaseError(err);
        });
      }
      verifyReplayProtection(token) {
        if (!validator.isNonEmptyString(token)) {
          throw new FirebaseAppCheckError("invalid-argument", "`token` must be a non-empty string.");
        }
        return this.getVerifyTokenUrl().then((url) => {
          const request = {
            method: "POST",
            url,
            headers: FIREBASE_APP_CHECK_CONFIG_HEADERS,
            data: { app_check_token: token }
          };
          return this.httpClient.send(request);
        }).then((resp) => {
          if (typeof resp.data.alreadyConsumed !== "undefined" && !validator.isBoolean(resp.data?.alreadyConsumed)) {
            throw new FirebaseAppCheckError("invalid-argument", "`alreadyConsumed` must be a boolean value.");
          }
          return resp.data.alreadyConsumed || false;
        }).catch((err) => {
          throw this.toFirebaseError(err);
        });
      }
      getUrl(appId) {
        return this.getProjectId().then((projectId) => {
          const urlParams = {
            projectId,
            appId
          };
          const baseUrl = utils.formatString(FIREBASE_APP_CHECK_V1_API_URL_FORMAT, urlParams);
          return utils.formatString(baseUrl);
        });
      }
      getVerifyTokenUrl() {
        return this.getProjectId().then((projectId) => {
          const urlParams = {
            projectId
          };
          const baseUrl = utils.formatString(ONE_TIME_USE_TOKEN_VERIFICATION_URL_FORMAT, urlParams);
          return utils.formatString(baseUrl);
        });
      }
      getProjectId() {
        if (this.projectId) {
          return Promise.resolve(this.projectId);
        }
        return utils.findProjectId(this.app).then((projectId) => {
          if (!validator.isNonEmptyString(projectId)) {
            throw new FirebaseAppCheckError("unknown-error", "Failed to determine project ID. Initialize the SDK with service account credentials or set project ID as an app option. Alternatively, set the GOOGLE_CLOUD_PROJECT environment variable.");
          }
          this.projectId = projectId;
          return projectId;
        });
      }
      toFirebaseError(err) {
        if (err instanceof error_1.PrefixedFirebaseError) {
          return err;
        }
        const response = err.response;
        if (!response.isJson()) {
          return new FirebaseAppCheckError("unknown-error", `Unexpected response with status: ${response.status} and body: ${response.text}`);
        }
        const error = response.data.error || {};
        let code = "unknown-error";
        if (error.status && error.status in exports.APP_CHECK_ERROR_CODE_MAPPING) {
          code = exports.APP_CHECK_ERROR_CODE_MAPPING[error.status];
        }
        const message = error.message || `Unknown server error: ${response.text}`;
        return new FirebaseAppCheckError(code, message);
      }
      /**
       * Creates an AppCheckToken from the API response.
       *
       * @param resp - API response object.
       * @returns An AppCheckToken instance.
       */
      toAppCheckToken(resp) {
        const token = resp.data.token;
        const ttlMillis = this.stringToMilliseconds(resp.data.ttl);
        return {
          token,
          ttlMillis
        };
      }
      /**
       * Converts a duration string with the suffix `s` to milliseconds.
       *
       * @param duration - The duration as a string with the suffix "s" preceded by the
       * number of seconds, with fractional seconds. For example, 3 seconds with 0 nanoseconds
       * is expressed as "3s", while 3 seconds and 1 nanosecond is expressed as "3.000000001s",
       * and 3 seconds and 1 microsecond is expressed as "3.000001s".
       *
       * @returns The duration in milliseconds.
       */
      stringToMilliseconds(duration) {
        if (!validator.isNonEmptyString(duration) || !duration.endsWith("s")) {
          throw new FirebaseAppCheckError("invalid-argument", "`ttl` must be a valid duration string with the suffix `s`.");
        }
        const seconds = duration.slice(0, -1);
        return Math.floor(Number(seconds) * 1e3);
      }
    };
    exports.AppCheckApiClient = AppCheckApiClient;
    exports.APP_CHECK_ERROR_CODE_MAPPING = {
      ABORTED: "aborted",
      INVALID_ARGUMENT: "invalid-argument",
      INVALID_CREDENTIAL: "invalid-credential",
      INTERNAL: "internal-error",
      PERMISSION_DENIED: "permission-denied",
      UNAUTHENTICATED: "unauthenticated",
      NOT_FOUND: "not-found",
      UNKNOWN: "unknown-error"
    };
    var FirebaseAppCheckError = class _FirebaseAppCheckError extends error_1.PrefixedFirebaseError {
      constructor(code, message) {
        super("app-check", code, message);
        this.__proto__ = _FirebaseAppCheckError.prototype;
      }
    };
    exports.FirebaseAppCheckError = FirebaseAppCheckError;
  }
});

// ../../app/node_modules/firebase-admin/lib/utils/crypto-signer.js
var require_crypto_signer = __commonJS({
  "../../app/node_modules/firebase-admin/lib/utils/crypto-signer.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.CryptoSignerErrorCode = exports.CryptoSignerError = exports.cryptoSignerFromApp = exports.IAMSigner = exports.ServiceAccountSigner = void 0;
    var credential_internal_1 = require_credential_internal();
    var api_request_1 = require_api_request();
    var validator = require_validator();
    var ALGORITHM_RS256 = "RS256";
    var ServiceAccountSigner = class {
      /**
       * Creates a new CryptoSigner instance from the given service account credential.
       *
       * @param credential - A service account credential.
       */
      constructor(credential) {
        this.credential = credential;
        this.algorithm = ALGORITHM_RS256;
        if (!credential) {
          throw new CryptoSignerError({
            code: CryptoSignerErrorCode.INVALID_CREDENTIAL,
            message: "INTERNAL ASSERT: Must provide a service account credential to initialize ServiceAccountSigner."
          });
        }
      }
      /**
       * @inheritDoc
       */
      sign(buffer) {
        const crypto = __require("crypto");
        const sign = crypto.createSign("RSA-SHA256");
        sign.update(buffer);
        return Promise.resolve(sign.sign(this.credential.privateKey));
      }
      /**
       * @inheritDoc
       */
      getAccountId() {
        return Promise.resolve(this.credential.clientEmail);
      }
    };
    exports.ServiceAccountSigner = ServiceAccountSigner;
    var IAMSigner = class {
      constructor(httpClient, serviceAccountId) {
        this.algorithm = ALGORITHM_RS256;
        if (!httpClient) {
          throw new CryptoSignerError({
            code: CryptoSignerErrorCode.INVALID_ARGUMENT,
            message: "INTERNAL ASSERT: Must provide a HTTP client to initialize IAMSigner."
          });
        }
        if (typeof serviceAccountId !== "undefined" && !validator.isNonEmptyString(serviceAccountId)) {
          throw new CryptoSignerError({
            code: CryptoSignerErrorCode.INVALID_ARGUMENT,
            message: "INTERNAL ASSERT: Service account ID must be undefined or a non-empty string."
          });
        }
        this.httpClient = httpClient;
        this.serviceAccountId = serviceAccountId;
      }
      /**
       * @inheritDoc
       */
      sign(buffer) {
        return this.getAccountId().then((serviceAccount) => {
          const request = {
            method: "POST",
            url: `https://iamcredentials.googleapis.com/v1/projects/-/serviceAccounts/${serviceAccount}:signBlob`,
            data: { payload: buffer.toString("base64") }
          };
          return this.httpClient.send(request);
        }).then((response) => {
          return Buffer.from(response.data.signedBlob, "base64");
        }).catch((err) => {
          if (err instanceof api_request_1.RequestResponseError) {
            throw new CryptoSignerError({
              code: CryptoSignerErrorCode.SERVER_ERROR,
              message: err.message,
              cause: err
            });
          }
          throw err;
        });
      }
      /**
       * @inheritDoc
       */
      getAccountId() {
        if (validator.isNonEmptyString(this.serviceAccountId)) {
          return Promise.resolve(this.serviceAccountId);
        }
        const request = {
          method: "GET",
          url: "http://metadata/computeMetadata/v1/instance/service-accounts/default/email",
          headers: {
            "Metadata-Flavor": "Google"
          }
        };
        const client = new api_request_1.HttpClient();
        return client.send(request).then((response) => {
          if (!response.text) {
            throw new CryptoSignerError({
              code: CryptoSignerErrorCode.INTERNAL_ERROR,
              message: "HTTP Response missing payload"
            });
          }
          this.serviceAccountId = response.text;
          return response.text;
        }).catch((err) => {
          throw new CryptoSignerError({
            code: CryptoSignerErrorCode.INVALID_CREDENTIAL,
            message: `Failed to determine service account. Make sure to initialize the SDK with a service account credential. Alternatively specify a service account with iam.serviceAccounts.signBlob permission. Original error: ${err}`
          });
        });
      }
    };
    exports.IAMSigner = IAMSigner;
    function cryptoSignerFromApp(app) {
      const credential = app.options.credential;
      if (credential instanceof credential_internal_1.ServiceAccountCredential) {
        return new ServiceAccountSigner(credential);
      }
      return new IAMSigner(new api_request_1.AuthorizedHttpClient(app), app.options.serviceAccountId);
    }
    exports.cryptoSignerFromApp = cryptoSignerFromApp;
    var CryptoSignerError = class _CryptoSignerError extends Error {
      constructor(errorInfo) {
        super(errorInfo.message);
        this.errorInfo = errorInfo;
        this.__proto__ = _CryptoSignerError.prototype;
      }
      /** @returns The error code. */
      get code() {
        return this.errorInfo.code;
      }
      /** @returns The error message. */
      get message() {
        return this.errorInfo.message;
      }
      /** @returns The error data. */
      get cause() {
        return this.errorInfo.cause;
      }
    };
    exports.CryptoSignerError = CryptoSignerError;
    var CryptoSignerErrorCode = class {
    };
    exports.CryptoSignerErrorCode = CryptoSignerErrorCode;
    CryptoSignerErrorCode.INVALID_ARGUMENT = "invalid-argument";
    CryptoSignerErrorCode.INTERNAL_ERROR = "internal-error";
    CryptoSignerErrorCode.INVALID_CREDENTIAL = "invalid-credential";
    CryptoSignerErrorCode.SERVER_ERROR = "server-error";
  }
});

// ../../app/node_modules/firebase-admin/lib/app-check/token-generator.js
var require_token_generator = __commonJS({
  "../../app/node_modules/firebase-admin/lib/app-check/token-generator.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.appCheckErrorFromCryptoSignerError = exports.AppCheckTokenGenerator = void 0;
    var validator = require_validator();
    var utils_1 = require_utils();
    var crypto_signer_1 = require_crypto_signer();
    var app_check_api_client_internal_1 = require_app_check_api_client_internal();
    var ONE_MINUTE_IN_SECONDS = 60;
    var ONE_MINUTE_IN_MILLIS = ONE_MINUTE_IN_SECONDS * 1e3;
    var ONE_DAY_IN_MILLIS = 24 * 60 * 60 * 1e3;
    var FIREBASE_APP_CHECK_AUDIENCE = "https://firebaseappcheck.googleapis.com/google.firebase.appcheck.v1.TokenExchangeService";
    var AppCheckTokenGenerator = class {
      /**
       * The AppCheckTokenGenerator class constructor.
       *
       * @param signer - The CryptoSigner instance for this token generator.
       * @constructor
       */
      constructor(signer) {
        if (!validator.isNonNullObject(signer)) {
          throw new app_check_api_client_internal_1.FirebaseAppCheckError("invalid-argument", "INTERNAL ASSERT: Must provide a CryptoSigner to use AppCheckTokenGenerator.");
        }
        this.signer = signer;
      }
      /**
       * Creates a new custom token that can be exchanged to an App Check token.
       *
       * @param appId - The Application ID to use for the generated token.
       *
       * @returns A Promise fulfilled with a custom token signed with a service account key
       * that can be exchanged to an App Check token.
       */
      createCustomToken(appId, options) {
        if (!validator.isNonEmptyString(appId)) {
          throw new app_check_api_client_internal_1.FirebaseAppCheckError("invalid-argument", "`appId` must be a non-empty string.");
        }
        let customOptions = {};
        if (typeof options !== "undefined") {
          customOptions = this.validateTokenOptions(options);
        }
        return this.signer.getAccountId().then((account) => {
          const header = {
            alg: this.signer.algorithm,
            typ: "JWT"
          };
          const iat = Math.floor(Date.now() / 1e3);
          const body = {
            iss: account,
            sub: account,
            app_id: appId,
            aud: FIREBASE_APP_CHECK_AUDIENCE,
            exp: iat + ONE_MINUTE_IN_SECONDS * 5,
            iat,
            ...customOptions
          };
          const token = `${this.encodeSegment(header)}.${this.encodeSegment(body)}`;
          return this.signer.sign(Buffer.from(token)).then((signature) => {
            return `${token}.${this.encodeSegment(signature)}`;
          });
        }).catch((err) => {
          throw appCheckErrorFromCryptoSignerError(err);
        });
      }
      encodeSegment(segment) {
        const buffer = segment instanceof Buffer ? segment : Buffer.from(JSON.stringify(segment));
        return (0, utils_1.toWebSafeBase64)(buffer).replace(/=+$/, "");
      }
      /**
       * Checks if a given `AppCheckTokenOptions` object is valid. If successful, returns an object with
       * custom properties.
       *
       * @param options - An options object to be validated.
       * @returns A custom object with ttl converted to protobuf Duration string format.
       */
      validateTokenOptions(options) {
        if (!validator.isNonNullObject(options)) {
          throw new app_check_api_client_internal_1.FirebaseAppCheckError("invalid-argument", "AppCheckTokenOptions must be a non-null object.");
        }
        if (typeof options.ttlMillis !== "undefined") {
          if (!validator.isNumber(options.ttlMillis)) {
            throw new app_check_api_client_internal_1.FirebaseAppCheckError("invalid-argument", "ttlMillis must be a duration in milliseconds.");
          }
          if (options.ttlMillis < ONE_MINUTE_IN_MILLIS * 30 || options.ttlMillis > ONE_DAY_IN_MILLIS * 7) {
            throw new app_check_api_client_internal_1.FirebaseAppCheckError("invalid-argument", "ttlMillis must be a duration in milliseconds between 30 minutes and 7 days (inclusive).");
          }
          return { ttl: (0, utils_1.transformMillisecondsToSecondsString)(options.ttlMillis) };
        }
        return {};
      }
    };
    exports.AppCheckTokenGenerator = AppCheckTokenGenerator;
    function appCheckErrorFromCryptoSignerError(err) {
      if (!(err instanceof crypto_signer_1.CryptoSignerError)) {
        return err;
      }
      if (err.code === crypto_signer_1.CryptoSignerErrorCode.SERVER_ERROR && validator.isNonNullObject(err.cause)) {
        const httpError = err.cause;
        const errorResponse = httpError.response.data;
        if (errorResponse?.error) {
          const status = errorResponse.error.status;
          const description = errorResponse.error.message || JSON.stringify(httpError.response);
          let code = "unknown-error";
          if (status && status in app_check_api_client_internal_1.APP_CHECK_ERROR_CODE_MAPPING) {
            code = app_check_api_client_internal_1.APP_CHECK_ERROR_CODE_MAPPING[status];
          }
          return new app_check_api_client_internal_1.FirebaseAppCheckError(code, `Error returned from server while signing a custom token: ${description}`);
        }
        return new app_check_api_client_internal_1.FirebaseAppCheckError("internal-error", "Error returned from server: " + JSON.stringify(errorResponse) + ".");
      }
      return new app_check_api_client_internal_1.FirebaseAppCheckError(mapToAppCheckErrorCode(err.code), err.message);
    }
    exports.appCheckErrorFromCryptoSignerError = appCheckErrorFromCryptoSignerError;
    function mapToAppCheckErrorCode(code) {
      switch (code) {
        case crypto_signer_1.CryptoSignerErrorCode.INVALID_CREDENTIAL:
          return "invalid-credential";
        case crypto_signer_1.CryptoSignerErrorCode.INVALID_ARGUMENT:
          return "invalid-argument";
        default:
          return "internal-error";
      }
    }
  }
});

// ../../app/node_modules/firebase-admin/lib/utils/jwt.js
var require_jwt = __commonJS({
  "../../app/node_modules/firebase-admin/lib/utils/jwt.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.JwtErrorCode = exports.JwtError = exports.decodeJwt = exports.verifyJwtSignature = exports.EmulatorSignatureVerifier = exports.PublicKeySignatureVerifier = exports.UrlKeyFetcher = exports.JwksFetcher = exports.ALGORITHM_RS256 = void 0;
    var validator = require_validator();
    var jwt = __require("jsonwebtoken");
    var jwks = __require("jwks-rsa");
    var api_request_1 = require_api_request();
    exports.ALGORITHM_RS256 = "RS256";
    var JWT_CALLBACK_ERROR_PREFIX = "error in secret or public key callback: ";
    var NO_MATCHING_KID_ERROR_MESSAGE = "no-matching-kid-error";
    var NO_KID_IN_HEADER_ERROR_MESSAGE = "no-kid-in-header-error";
    var HOUR_IN_SECONDS = 3600;
    var JwksFetcher = class {
      constructor(jwksUrl, httpAgent) {
        this.publicKeysExpireAt = 0;
        if (!validator.isURL(jwksUrl)) {
          throw new Error("The provided JWKS URL is not a valid URL.");
        }
        this.client = jwks({
          jwksUri: jwksUrl,
          cache: false,
          requestAgent: httpAgent
        });
      }
      fetchPublicKeys() {
        if (this.shouldRefresh()) {
          return this.refresh();
        }
        return Promise.resolve(this.publicKeys);
      }
      shouldRefresh() {
        return !this.publicKeys || this.publicKeysExpireAt <= Date.now();
      }
      refresh() {
        return this.client.getSigningKeys().then((signingKeys) => {
          this.publicKeysExpireAt = 0;
          const newKeys = signingKeys.reduce((map, signingKey) => {
            map[signingKey.kid] = signingKey.getPublicKey();
            return map;
          }, {});
          this.publicKeysExpireAt = Date.now() + HOUR_IN_SECONDS * 6 * 1e3;
          this.publicKeys = newKeys;
          return newKeys;
        }).catch((err) => {
          throw new Error(`Error fetching Json Web Keys: ${err.message}`);
        });
      }
    };
    exports.JwksFetcher = JwksFetcher;
    var UrlKeyFetcher = class {
      constructor(clientCertUrl, httpAgent) {
        this.clientCertUrl = clientCertUrl;
        this.httpAgent = httpAgent;
        this.publicKeysExpireAt = 0;
        if (!validator.isURL(clientCertUrl)) {
          throw new Error("The provided public client certificate URL is not a valid URL.");
        }
      }
      /**
       * Fetches the public keys for the Google certs.
       *
       * @returns A promise fulfilled with public keys for the Google certs.
       */
      fetchPublicKeys() {
        if (this.shouldRefresh()) {
          return this.refresh();
        }
        return Promise.resolve(this.publicKeys);
      }
      /**
       * Checks if the cached public keys need to be refreshed.
       *
       * @returns Whether the keys should be fetched from the client certs url or not.
       */
      shouldRefresh() {
        return !this.publicKeys || this.publicKeysExpireAt <= Date.now();
      }
      refresh() {
        const client = new api_request_1.HttpClient();
        const request = {
          method: "GET",
          url: this.clientCertUrl,
          httpAgent: this.httpAgent
        };
        return client.send(request).then((resp) => {
          if (!resp.isJson() || resp.data.error) {
            throw new api_request_1.RequestResponseError(resp);
          }
          this.publicKeysExpireAt = 0;
          if (Object.prototype.hasOwnProperty.call(resp.headers, "cache-control")) {
            const cacheControlHeader = resp.headers["cache-control"];
            const parts = cacheControlHeader.split(",");
            parts.forEach((part) => {
              const subParts = part.trim().split("=");
              if (subParts[0] === "max-age") {
                const maxAge = +subParts[1];
                this.publicKeysExpireAt = Date.now() + maxAge * 1e3;
              }
            });
          }
          this.publicKeys = resp.data;
          return resp.data;
        }).catch((err) => {
          if (err instanceof api_request_1.RequestResponseError) {
            let errorMessage = "Error fetching public keys for Google certs: ";
            const resp = err.response;
            if (resp.isJson() && resp.data.error) {
              errorMessage += `${resp.data.error}`;
              if (resp.data.error_description) {
                errorMessage += " (" + resp.data.error_description + ")";
              }
            } else {
              errorMessage += `${resp.text}`;
            }
            throw new Error(errorMessage);
          }
          throw err;
        });
      }
    };
    exports.UrlKeyFetcher = UrlKeyFetcher;
    var PublicKeySignatureVerifier = class _PublicKeySignatureVerifier {
      constructor(keyFetcher) {
        this.keyFetcher = keyFetcher;
        if (!validator.isNonNullObject(keyFetcher)) {
          throw new Error("The provided key fetcher is not an object or null.");
        }
      }
      static withCertificateUrl(clientCertUrl, httpAgent) {
        return new _PublicKeySignatureVerifier(new UrlKeyFetcher(clientCertUrl, httpAgent));
      }
      static withJwksUrl(jwksUrl, httpAgent) {
        return new _PublicKeySignatureVerifier(new JwksFetcher(jwksUrl, httpAgent));
      }
      verify(token) {
        if (!validator.isString(token)) {
          return Promise.reject(new JwtError(JwtErrorCode.INVALID_ARGUMENT, "The provided token must be a string."));
        }
        return verifyJwtSignature(token, getKeyCallback(this.keyFetcher), { algorithms: [exports.ALGORITHM_RS256] }).catch((error) => {
          if (error.code === JwtErrorCode.NO_KID_IN_HEADER) {
            return this.verifyWithoutKid(token);
          }
          throw error;
        });
      }
      verifyWithoutKid(token) {
        return this.keyFetcher.fetchPublicKeys().then((publicKeys) => this.verifyWithAllKeys(token, publicKeys));
      }
      verifyWithAllKeys(token, keys) {
        const promises = [];
        Object.values(keys).forEach((key) => {
          const result = verifyJwtSignature(token, key).then(() => true).catch((error) => {
            if (error.code === JwtErrorCode.TOKEN_EXPIRED) {
              throw error;
            }
            return false;
          });
          promises.push(result);
        });
        return Promise.all(promises).then((result) => {
          if (result.every((r) => r === false)) {
            throw new JwtError(JwtErrorCode.INVALID_SIGNATURE, "Invalid token signature.");
          }
        });
      }
    };
    exports.PublicKeySignatureVerifier = PublicKeySignatureVerifier;
    var EmulatorSignatureVerifier = class {
      verify(token) {
        return verifyJwtSignature(token, void 0, { algorithms: ["none"] });
      }
    };
    exports.EmulatorSignatureVerifier = EmulatorSignatureVerifier;
    function getKeyCallback(fetcher) {
      return (header, callback) => {
        if (!header.kid) {
          callback(new Error(NO_KID_IN_HEADER_ERROR_MESSAGE));
        }
        const kid = header.kid || "";
        fetcher.fetchPublicKeys().then((publicKeys) => {
          if (!Object.prototype.hasOwnProperty.call(publicKeys, kid)) {
            callback(new Error(NO_MATCHING_KID_ERROR_MESSAGE));
          } else {
            callback(null, publicKeys[kid]);
          }
        }).catch((error) => {
          callback(error);
        });
      };
    }
    function verifyJwtSignature(token, secretOrPublicKey, options) {
      if (!validator.isString(token)) {
        return Promise.reject(new JwtError(JwtErrorCode.INVALID_ARGUMENT, "The provided token must be a string."));
      }
      return new Promise((resolve, reject) => {
        jwt.verify(token, secretOrPublicKey, options, (error) => {
          if (!error) {
            return resolve();
          }
          if (error.name === "TokenExpiredError") {
            return reject(new JwtError(JwtErrorCode.TOKEN_EXPIRED, "The provided token has expired. Get a fresh token from your client app and try again."));
          } else if (error.name === "JsonWebTokenError") {
            if (error.message && error.message.includes(JWT_CALLBACK_ERROR_PREFIX)) {
              const message = error.message.split(JWT_CALLBACK_ERROR_PREFIX).pop() || "Error fetching public keys.";
              let code = JwtErrorCode.KEY_FETCH_ERROR;
              if (message === NO_MATCHING_KID_ERROR_MESSAGE) {
                code = JwtErrorCode.NO_MATCHING_KID;
              } else if (message === NO_KID_IN_HEADER_ERROR_MESSAGE) {
                code = JwtErrorCode.NO_KID_IN_HEADER;
              }
              return reject(new JwtError(code, message));
            }
          }
          return reject(new JwtError(JwtErrorCode.INVALID_SIGNATURE, error.message));
        });
      });
    }
    exports.verifyJwtSignature = verifyJwtSignature;
    function decodeJwt(jwtToken) {
      if (!validator.isString(jwtToken)) {
        return Promise.reject(new JwtError(JwtErrorCode.INVALID_ARGUMENT, "The provided token must be a string."));
      }
      const fullDecodedToken = jwt.decode(jwtToken, {
        complete: true
      });
      if (!fullDecodedToken) {
        return Promise.reject(new JwtError(JwtErrorCode.INVALID_ARGUMENT, "Decoding token failed."));
      }
      const header = fullDecodedToken?.header;
      const payload = fullDecodedToken?.payload;
      return Promise.resolve({ header, payload });
    }
    exports.decodeJwt = decodeJwt;
    var JwtError = class _JwtError extends Error {
      constructor(code, message) {
        super(message);
        this.code = code;
        this.message = message;
        this.__proto__ = _JwtError.prototype;
      }
    };
    exports.JwtError = JwtError;
    var JwtErrorCode;
    (function(JwtErrorCode2) {
      JwtErrorCode2["INVALID_ARGUMENT"] = "invalid-argument";
      JwtErrorCode2["INVALID_CREDENTIAL"] = "invalid-credential";
      JwtErrorCode2["TOKEN_EXPIRED"] = "token-expired";
      JwtErrorCode2["INVALID_SIGNATURE"] = "invalid-token";
      JwtErrorCode2["NO_MATCHING_KID"] = "no-matching-kid-error";
      JwtErrorCode2["NO_KID_IN_HEADER"] = "no-kid-error";
      JwtErrorCode2["KEY_FETCH_ERROR"] = "key-fetch-error";
    })(JwtErrorCode || (exports.JwtErrorCode = JwtErrorCode = {}));
  }
});

// ../../app/node_modules/firebase-admin/lib/app-check/token-verifier.js
var require_token_verifier = __commonJS({
  "../../app/node_modules/firebase-admin/lib/app-check/token-verifier.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.AppCheckTokenVerifier = void 0;
    var validator = require_validator();
    var util = require_utils();
    var app_check_api_client_internal_1 = require_app_check_api_client_internal();
    var jwt_1 = require_jwt();
    var APP_CHECK_ISSUER = "https://firebaseappcheck.googleapis.com/";
    var JWKS_URL = "https://firebaseappcheck.googleapis.com/v1/jwks";
    var AppCheckTokenVerifier = class {
      constructor(app) {
        this.app = app;
        this.signatureVerifier = jwt_1.PublicKeySignatureVerifier.withJwksUrl(JWKS_URL, app.options.httpAgent);
      }
      /**
       * Verifies the format and signature of a Firebase App Check token.
       *
       * @param token - The Firebase Auth JWT token to verify.
       * @returns A promise fulfilled with the decoded claims of the Firebase App Check token.
       */
      verifyToken(token) {
        if (!validator.isString(token)) {
          throw new app_check_api_client_internal_1.FirebaseAppCheckError("invalid-argument", "App check token must be a non-null string.");
        }
        return this.ensureProjectId().then((projectId) => {
          return this.decodeAndVerify(token, projectId);
        }).then((decoded) => {
          const decodedAppCheckToken = decoded.payload;
          decodedAppCheckToken.app_id = decodedAppCheckToken.sub;
          return decodedAppCheckToken;
        });
      }
      ensureProjectId() {
        return util.findProjectId(this.app).then((projectId) => {
          if (!validator.isNonEmptyString(projectId)) {
            throw new app_check_api_client_internal_1.FirebaseAppCheckError("invalid-credential", "Must initialize app with a cert credential or set your Firebase project ID as the GOOGLE_CLOUD_PROJECT environment variable to verify an App Check token.");
          }
          return projectId;
        });
      }
      decodeAndVerify(token, projectId) {
        return this.safeDecode(token).then((decodedToken) => {
          this.verifyContent(decodedToken, projectId);
          return this.verifySignature(token).then(() => decodedToken);
        });
      }
      safeDecode(jwtToken) {
        return (0, jwt_1.decodeJwt)(jwtToken).catch(() => {
          const errorMessage = "Decoding App Check token failed. Make sure you passed the entire string JWT which represents the Firebase App Check token.";
          throw new app_check_api_client_internal_1.FirebaseAppCheckError("invalid-argument", errorMessage);
        });
      }
      /**
       * Verifies the content of a Firebase App Check JWT.
       *
       * @param fullDecodedToken - The decoded JWT.
       * @param projectId - The Firebase Project Id.
       */
      verifyContent(fullDecodedToken, projectId) {
        const header = fullDecodedToken.header;
        const payload = fullDecodedToken.payload;
        const projectIdMatchMessage = " Make sure the App Check token comes from the same Firebase project as the service account used to authenticate this SDK.";
        const scopedProjectId = `projects/${projectId}`;
        let errorMessage;
        if (header.alg !== jwt_1.ALGORITHM_RS256) {
          errorMessage = 'The provided App Check token has incorrect algorithm. Expected "' + jwt_1.ALGORITHM_RS256 + '" but got "' + header.alg + '".';
        } else if (!validator.isNonEmptyArray(payload.aud) || !payload.aud.includes(scopedProjectId)) {
          errorMessage = 'The provided App Check token has incorrect "aud" (audience) claim. Expected "' + scopedProjectId + '" but got "' + payload.aud + '".' + projectIdMatchMessage;
        } else if (typeof payload.iss !== "string" || !payload.iss.startsWith(APP_CHECK_ISSUER)) {
          errorMessage = 'The provided App Check token has incorrect "iss" (issuer) claim.';
        } else if (typeof payload.sub !== "string") {
          errorMessage = 'The provided App Check token has no "sub" (subject) claim.';
        } else if (payload.sub === "") {
          errorMessage = 'The provided App Check token has an empty string "sub" (subject) claim.';
        }
        if (errorMessage) {
          throw new app_check_api_client_internal_1.FirebaseAppCheckError("invalid-argument", errorMessage);
        }
      }
      verifySignature(jwtToken) {
        return this.signatureVerifier.verify(jwtToken).catch((error) => {
          throw this.mapJwtErrorToAppCheckError(error);
        });
      }
      /**
       * Maps JwtError to FirebaseAppCheckError
       *
       * @param error - JwtError to be mapped.
       * @returns FirebaseAppCheckError instance.
       */
      mapJwtErrorToAppCheckError(error) {
        if (error.code === jwt_1.JwtErrorCode.TOKEN_EXPIRED) {
          const errorMessage = "The provided App Check token has expired. Get a fresh App Check token from your client app and try again.";
          return new app_check_api_client_internal_1.FirebaseAppCheckError("app-check-token-expired", errorMessage);
        } else if (error.code === jwt_1.JwtErrorCode.INVALID_SIGNATURE) {
          const errorMessage = "The provided App Check token has invalid signature.";
          return new app_check_api_client_internal_1.FirebaseAppCheckError("invalid-argument", errorMessage);
        } else if (error.code === jwt_1.JwtErrorCode.NO_MATCHING_KID) {
          const errorMessage = 'The provided App Check token has "kid" claim which does not correspond to a known public key. Most likely the provided App Check token is expired, so get a fresh token from your client app and try again.';
          return new app_check_api_client_internal_1.FirebaseAppCheckError("invalid-argument", errorMessage);
        }
        return new app_check_api_client_internal_1.FirebaseAppCheckError("invalid-argument", error.message);
      }
    };
    exports.AppCheckTokenVerifier = AppCheckTokenVerifier;
  }
});

// ../../app/node_modules/firebase-admin/lib/app-check/app-check.js
var require_app_check = __commonJS({
  "../../app/node_modules/firebase-admin/lib/app-check/app-check.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.AppCheck = void 0;
    var validator = require_validator();
    var app_check_api_client_internal_1 = require_app_check_api_client_internal();
    var token_generator_1 = require_token_generator();
    var token_verifier_1 = require_token_verifier();
    var crypto_signer_1 = require_crypto_signer();
    var AppCheck = class {
      /**
       * @param app - The app for this AppCheck service.
       * @constructor
       * @internal
       */
      constructor(app) {
        this.app = app;
        this.client = new app_check_api_client_internal_1.AppCheckApiClient(app);
        try {
          this.tokenGenerator = new token_generator_1.AppCheckTokenGenerator((0, crypto_signer_1.cryptoSignerFromApp)(app));
        } catch (err) {
          throw (0, token_generator_1.appCheckErrorFromCryptoSignerError)(err);
        }
        this.appCheckTokenVerifier = new token_verifier_1.AppCheckTokenVerifier(app);
      }
      /**
       * Creates a new {@link AppCheckToken} that can be sent
       * back to a client.
       *
       * @param appId - The app ID to use as the JWT app_id.
       * @param options - Optional options object when creating a new App Check Token.
       *
       * @returns A promise that fulfills with a `AppCheckToken`.
       */
      createToken(appId, options) {
        return this.tokenGenerator.createCustomToken(appId, options).then((customToken) => {
          return this.client.exchangeToken(customToken, appId);
        });
      }
      /**
       * Verifies a Firebase App Check token (JWT). If the token is valid, the promise is
       * fulfilled with the token's decoded claims; otherwise, the promise is
       * rejected.
       *
       * @param appCheckToken - The App Check token to verify.
       * @param options - Optional {@link VerifyAppCheckTokenOptions} object when verifying an App Check Token.
       *
       * @returns A promise fulfilled with the token's decoded claims
       *   if the App Check token is valid; otherwise, a rejected promise.
       */
      verifyToken(appCheckToken, options) {
        this.validateVerifyAppCheckTokenOptions(options);
        return this.appCheckTokenVerifier.verifyToken(appCheckToken).then((decodedToken) => {
          if (options?.consume) {
            return this.client.verifyReplayProtection(appCheckToken).then((alreadyConsumed) => {
              return {
                alreadyConsumed,
                appId: decodedToken.app_id,
                token: decodedToken
              };
            });
          }
          return {
            appId: decodedToken.app_id,
            token: decodedToken
          };
        });
      }
      validateVerifyAppCheckTokenOptions(options) {
        if (typeof options === "undefined") {
          return;
        }
        if (!validator.isNonNullObject(options)) {
          throw new app_check_api_client_internal_1.FirebaseAppCheckError("invalid-argument", "VerifyAppCheckTokenOptions must be a non-null object.");
        }
      }
    };
    exports.AppCheck = AppCheck;
  }
});

// ../../app/node_modules/firebase-admin/lib/app-check/index.js
var require_app_check2 = __commonJS({
  "../../app/node_modules/firebase-admin/lib/app-check/index.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.getAppCheck = exports.AppCheck = void 0;
    var app_1 = require_app();
    var app_check_1 = require_app_check();
    var app_check_2 = require_app_check();
    Object.defineProperty(exports, "AppCheck", { enumerable: true, get: function() {
      return app_check_2.AppCheck;
    } });
    function getAppCheck2(app) {
      if (typeof app === "undefined") {
        app = (0, app_1.getApp)();
      }
      const firebaseApp = app;
      return firebaseApp.getOrInitService("appCheck", (app2) => new app_check_1.AppCheck(app2));
    }
    exports.getAppCheck = getAppCheck2;
  }
});

// ../../app/node_modules/firebase-admin/lib/auth/user-import-builder.js
var require_user_import_builder = __commonJS({
  "../../app/node_modules/firebase-admin/lib/auth/user-import-builder.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.UserImportBuilder = exports.convertMultiFactorInfoToServerFormat = void 0;
    var deep_copy_1 = require_deep_copy();
    var utils = require_utils();
    var validator = require_validator();
    var error_1 = require_error();
    function convertMultiFactorInfoToServerFormat(multiFactorInfo) {
      let enrolledAt;
      if (typeof multiFactorInfo.enrollmentTime !== "undefined") {
        if (validator.isUTCDateString(multiFactorInfo.enrollmentTime)) {
          enrolledAt = new Date(multiFactorInfo.enrollmentTime).toISOString();
        } else {
          throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_ENROLLMENT_TIME, `The second factor "enrollmentTime" for "${multiFactorInfo.uid}" must be a valid UTC date string.`);
        }
      }
      if (isPhoneFactor(multiFactorInfo)) {
        const authFactorInfo = {
          mfaEnrollmentId: multiFactorInfo.uid,
          displayName: multiFactorInfo.displayName,
          // Required for all phone second factors.
          phoneInfo: multiFactorInfo.phoneNumber,
          enrolledAt
        };
        for (const objKey in authFactorInfo) {
          if (typeof authFactorInfo[objKey] === "undefined") {
            delete authFactorInfo[objKey];
          }
        }
        return authFactorInfo;
      } else {
        throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.UNSUPPORTED_SECOND_FACTOR, `Unsupported second factor "${JSON.stringify(multiFactorInfo)}" provided.`);
      }
    }
    exports.convertMultiFactorInfoToServerFormat = convertMultiFactorInfoToServerFormat;
    function isPhoneFactor(multiFactorInfo) {
      return multiFactorInfo.factorId === "phone";
    }
    function getNumberField(obj, key) {
      if (typeof obj[key] !== "undefined" && obj[key] !== null) {
        return parseInt(obj[key].toString(), 10);
      }
      return NaN;
    }
    function populateUploadAccountUser(user, userValidator) {
      const result = {
        localId: user.uid,
        email: user.email,
        emailVerified: user.emailVerified,
        displayName: user.displayName,
        disabled: user.disabled,
        photoUrl: user.photoURL,
        phoneNumber: user.phoneNumber,
        providerUserInfo: [],
        mfaInfo: [],
        tenantId: user.tenantId,
        customAttributes: user.customClaims && JSON.stringify(user.customClaims)
      };
      if (typeof user.passwordHash !== "undefined") {
        if (!validator.isBuffer(user.passwordHash)) {
          throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_PASSWORD_HASH);
        }
        result.passwordHash = utils.toWebSafeBase64(user.passwordHash);
      }
      if (typeof user.passwordSalt !== "undefined") {
        if (!validator.isBuffer(user.passwordSalt)) {
          throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_PASSWORD_SALT);
        }
        result.salt = utils.toWebSafeBase64(user.passwordSalt);
      }
      if (validator.isNonNullObject(user.metadata)) {
        if (validator.isNonEmptyString(user.metadata.creationTime)) {
          result.createdAt = new Date(user.metadata.creationTime).getTime();
        }
        if (validator.isNonEmptyString(user.metadata.lastSignInTime)) {
          result.lastLoginAt = new Date(user.metadata.lastSignInTime).getTime();
        }
      }
      if (validator.isArray(user.providerData)) {
        user.providerData.forEach((providerData) => {
          result.providerUserInfo.push({
            providerId: providerData.providerId,
            rawId: providerData.uid,
            email: providerData.email,
            displayName: providerData.displayName,
            photoUrl: providerData.photoURL
          });
        });
      }
      if (validator.isNonNullObject(user.multiFactor) && validator.isNonEmptyArray(user.multiFactor.enrolledFactors)) {
        user.multiFactor.enrolledFactors.forEach((multiFactorInfo) => {
          result.mfaInfo.push(convertMultiFactorInfoToServerFormat(multiFactorInfo));
        });
      }
      let key;
      for (key in result) {
        if (typeof result[key] === "undefined") {
          delete result[key];
        }
      }
      if (result.providerUserInfo.length === 0) {
        delete result.providerUserInfo;
      }
      if (result.mfaInfo.length === 0) {
        delete result.mfaInfo;
      }
      if (typeof userValidator === "function") {
        userValidator(result);
      }
      return result;
    }
    var UserImportBuilder = class {
      /**
       * @param {UserImportRecord[]} users The list of user records to import.
       * @param {UserImportOptions=} options The import options which includes hashing
       *     algorithm details.
       * @param {ValidatorFunction=} userRequestValidator The user request validator function.
       * @constructor
       */
      constructor(users, options, userRequestValidator) {
        this.requiresHashOptions = false;
        this.validatedUsers = [];
        this.userImportResultErrors = [];
        this.indexMap = {};
        this.validatedUsers = this.populateUsers(users, userRequestValidator);
        this.validatedOptions = this.populateOptions(options, this.requiresHashOptions);
      }
      /**
       * Returns the corresponding constructed uploadAccount request.
       * @returns {UploadAccountRequest} The constructed uploadAccount request.
       */
      buildRequest() {
        const users = this.validatedUsers.map((user) => {
          return (0, deep_copy_1.deepCopy)(user);
        });
        return (0, deep_copy_1.deepExtend)({ users }, (0, deep_copy_1.deepCopy)(this.validatedOptions));
      }
      /**
       * Populates the UserImportResult using the client side detected errors and the server
       * side returned errors.
       * @returns {UserImportResult} The user import result based on the returned failed
       *     uploadAccount response.
       */
      buildResponse(failedUploads) {
        const importResult = {
          successCount: this.validatedUsers.length,
          failureCount: this.userImportResultErrors.length,
          errors: (0, deep_copy_1.deepCopy)(this.userImportResultErrors)
        };
        importResult.failureCount += failedUploads.length;
        importResult.successCount -= failedUploads.length;
        failedUploads.forEach((failedUpload) => {
          importResult.errors.push({
            // Map backend request index to original developer provided array index.
            index: this.indexMap[failedUpload.index],
            error: new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_USER_IMPORT, failedUpload.message)
          });
        });
        importResult.errors.sort((a, b) => {
          return a.index - b.index;
        });
        return importResult;
      }
      /**
       * Validates and returns the hashing options of the uploadAccount request.
       * Throws an error whenever an invalid or missing options is detected.
       * @param {UserImportOptions} options The UserImportOptions.
       * @param {boolean} requiresHashOptions Whether to require hash options.
       * @returns {UploadAccountOptions} The populated UploadAccount options.
       */
      populateOptions(options, requiresHashOptions) {
        let populatedOptions;
        if (!requiresHashOptions) {
          return {};
        }
        if (!validator.isNonNullObject(options)) {
          throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_ARGUMENT, '"UserImportOptions" are required when importing users with passwords.');
        }
        if (!validator.isNonNullObject(options.hash)) {
          throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.MISSING_HASH_ALGORITHM, '"hash.algorithm" is missing from the provided "UserImportOptions".');
        }
        if (typeof options.hash.algorithm === "undefined" || !validator.isNonEmptyString(options.hash.algorithm)) {
          throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_HASH_ALGORITHM, '"hash.algorithm" must be a string matching the list of supported algorithms.');
        }
        let rounds;
        switch (options.hash.algorithm) {
          case "HMAC_SHA512":
          case "HMAC_SHA256":
          case "HMAC_SHA1":
          case "HMAC_MD5":
            if (!validator.isBuffer(options.hash.key)) {
              throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_HASH_KEY, `A non-empty "hash.key" byte buffer must be provided for hash algorithm ${options.hash.algorithm}.`);
            }
            populatedOptions = {
              hashAlgorithm: options.hash.algorithm,
              signerKey: utils.toWebSafeBase64(options.hash.key)
            };
            break;
          case "MD5":
          case "SHA1":
          case "SHA256":
          case "SHA512": {
            rounds = getNumberField(options.hash, "rounds");
            const minRounds = options.hash.algorithm === "MD5" ? 0 : 1;
            if (isNaN(rounds) || rounds < minRounds || rounds > 8192) {
              throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_HASH_ROUNDS, `A valid "hash.rounds" number between ${minRounds} and 8192 must be provided for hash algorithm ${options.hash.algorithm}.`);
            }
            populatedOptions = {
              hashAlgorithm: options.hash.algorithm,
              rounds
            };
            break;
          }
          case "PBKDF_SHA1":
          case "PBKDF2_SHA256":
            rounds = getNumberField(options.hash, "rounds");
            if (isNaN(rounds) || rounds < 0 || rounds > 12e4) {
              throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_HASH_ROUNDS, `A valid "hash.rounds" number between 0 and 120000 must be provided for hash algorithm ${options.hash.algorithm}.`);
            }
            populatedOptions = {
              hashAlgorithm: options.hash.algorithm,
              rounds
            };
            break;
          case "SCRYPT": {
            if (!validator.isBuffer(options.hash.key)) {
              throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_HASH_KEY, `A "hash.key" byte buffer must be provided for hash algorithm ${options.hash.algorithm}.`);
            }
            rounds = getNumberField(options.hash, "rounds");
            if (isNaN(rounds) || rounds <= 0 || rounds > 8) {
              throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_HASH_ROUNDS, `A valid "hash.rounds" number between 1 and 8 must be provided for hash algorithm ${options.hash.algorithm}.`);
            }
            const memoryCost = getNumberField(options.hash, "memoryCost");
            if (isNaN(memoryCost) || memoryCost <= 0 || memoryCost > 14) {
              throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_HASH_MEMORY_COST, `A valid "hash.memoryCost" number between 1 and 14 must be provided for hash algorithm ${options.hash.algorithm}.`);
            }
            if (typeof options.hash.saltSeparator !== "undefined" && !validator.isBuffer(options.hash.saltSeparator)) {
              throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_HASH_SALT_SEPARATOR, '"hash.saltSeparator" must be a byte buffer.');
            }
            populatedOptions = {
              hashAlgorithm: options.hash.algorithm,
              signerKey: utils.toWebSafeBase64(options.hash.key),
              rounds,
              memoryCost,
              saltSeparator: utils.toWebSafeBase64(options.hash.saltSeparator || Buffer.from(""))
            };
            break;
          }
          case "BCRYPT":
            populatedOptions = {
              hashAlgorithm: options.hash.algorithm
            };
            break;
          case "STANDARD_SCRYPT": {
            const cpuMemCost = getNumberField(options.hash, "memoryCost");
            if (isNaN(cpuMemCost)) {
              throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_HASH_MEMORY_COST, `A valid "hash.memoryCost" number must be provided for hash algorithm ${options.hash.algorithm}.`);
            }
            const parallelization = getNumberField(options.hash, "parallelization");
            if (isNaN(parallelization)) {
              throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_HASH_PARALLELIZATION, `A valid "hash.parallelization" number must be provided for hash algorithm ${options.hash.algorithm}.`);
            }
            const blockSize = getNumberField(options.hash, "blockSize");
            if (isNaN(blockSize)) {
              throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_HASH_BLOCK_SIZE, `A valid "hash.blockSize" number must be provided for hash algorithm ${options.hash.algorithm}.`);
            }
            const dkLen = getNumberField(options.hash, "derivedKeyLength");
            if (isNaN(dkLen)) {
              throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_HASH_DERIVED_KEY_LENGTH, `A valid "hash.derivedKeyLength" number must be provided for hash algorithm ${options.hash.algorithm}.`);
            }
            populatedOptions = {
              hashAlgorithm: options.hash.algorithm,
              cpuMemCost,
              parallelization,
              blockSize,
              dkLen
            };
            break;
          }
          default:
            throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_HASH_ALGORITHM, `Unsupported hash algorithm provider "${options.hash.algorithm}".`);
        }
        return populatedOptions;
      }
      /**
       * Validates and returns the users list of the uploadAccount request.
       * Whenever a user with an error is detected, the error is cached and will later be
       * merged into the user import result. This allows the processing of valid users without
       * failing early on the first error detected.
       * @param {UserImportRecord[]} users The UserImportRecords to convert to UnploadAccountUser
       *     objects.
       * @param {ValidatorFunction=} userValidator The user validator function.
       * @returns {UploadAccountUser[]} The populated uploadAccount users.
       */
      populateUsers(users, userValidator) {
        const populatedUsers = [];
        users.forEach((user, index) => {
          try {
            const result = populateUploadAccountUser(user, userValidator);
            if (typeof result.passwordHash !== "undefined") {
              this.requiresHashOptions = true;
            }
            populatedUsers.push(result);
            this.indexMap[populatedUsers.length - 1] = index;
          } catch (error) {
            this.userImportResultErrors.push({
              index,
              error
            });
          }
        });
        return populatedUsers;
      }
    };
    exports.UserImportBuilder = UserImportBuilder;
  }
});

// ../../app/node_modules/firebase-admin/lib/auth/action-code-settings-builder.js
var require_action_code_settings_builder = __commonJS({
  "../../app/node_modules/firebase-admin/lib/auth/action-code-settings-builder.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.ActionCodeSettingsBuilder = void 0;
    var validator = require_validator();
    var error_1 = require_error();
    var ActionCodeSettingsBuilder = class {
      /**
       * ActionCodeSettingsBuilder constructor.
       *
       * @param {ActionCodeSettings} actionCodeSettings The ActionCodeSettings
       *     object used to initiliaze this server request builder.
       * @constructor
       */
      constructor(actionCodeSettings) {
        if (!validator.isNonNullObject(actionCodeSettings)) {
          throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_ARGUMENT, '"ActionCodeSettings" must be a non-null object.');
        }
        if (typeof actionCodeSettings.url === "undefined") {
          throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.MISSING_CONTINUE_URI);
        } else if (!validator.isURL(actionCodeSettings.url)) {
          throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_CONTINUE_URI);
        }
        this.continueUrl = actionCodeSettings.url;
        if (typeof actionCodeSettings.handleCodeInApp !== "undefined" && !validator.isBoolean(actionCodeSettings.handleCodeInApp)) {
          throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_ARGUMENT, '"ActionCodeSettings.handleCodeInApp" must be a boolean.');
        }
        this.canHandleCodeInApp = actionCodeSettings.handleCodeInApp || false;
        if (typeof actionCodeSettings.dynamicLinkDomain !== "undefined" && !validator.isNonEmptyString(actionCodeSettings.dynamicLinkDomain)) {
          throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_DYNAMIC_LINK_DOMAIN);
        }
        this.dynamicLinkDomain = actionCodeSettings.dynamicLinkDomain;
        if (typeof actionCodeSettings.iOS !== "undefined") {
          if (!validator.isNonNullObject(actionCodeSettings.iOS)) {
            throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_ARGUMENT, '"ActionCodeSettings.iOS" must be a valid non-null object.');
          } else if (typeof actionCodeSettings.iOS.bundleId === "undefined") {
            throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.MISSING_IOS_BUNDLE_ID);
          } else if (!validator.isNonEmptyString(actionCodeSettings.iOS.bundleId)) {
            throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_ARGUMENT, '"ActionCodeSettings.iOS.bundleId" must be a valid non-empty string.');
          }
          this.ibi = actionCodeSettings.iOS.bundleId;
        }
        if (typeof actionCodeSettings.android !== "undefined") {
          if (!validator.isNonNullObject(actionCodeSettings.android)) {
            throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_ARGUMENT, '"ActionCodeSettings.android" must be a valid non-null object.');
          } else if (typeof actionCodeSettings.android.packageName === "undefined") {
            throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.MISSING_ANDROID_PACKAGE_NAME);
          } else if (!validator.isNonEmptyString(actionCodeSettings.android.packageName)) {
            throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_ARGUMENT, '"ActionCodeSettings.android.packageName" must be a valid non-empty string.');
          } else if (typeof actionCodeSettings.android.minimumVersion !== "undefined" && !validator.isNonEmptyString(actionCodeSettings.android.minimumVersion)) {
            throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_ARGUMENT, '"ActionCodeSettings.android.minimumVersion" must be a valid non-empty string.');
          } else if (typeof actionCodeSettings.android.installApp !== "undefined" && !validator.isBoolean(actionCodeSettings.android.installApp)) {
            throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_ARGUMENT, '"ActionCodeSettings.android.installApp" must be a valid boolean.');
          }
          this.apn = actionCodeSettings.android.packageName;
          this.amv = actionCodeSettings.android.minimumVersion;
          this.installApp = actionCodeSettings.android.installApp || false;
        }
      }
      /**
       * Returns the corresponding constructed server request corresponding to the
       * current ActionCodeSettings.
       *
       * @returns The constructed EmailActionCodeRequest request.
       */
      buildRequest() {
        const request = {
          continueUrl: this.continueUrl,
          canHandleCodeInApp: this.canHandleCodeInApp,
          dynamicLinkDomain: this.dynamicLinkDomain,
          androidPackageName: this.apn,
          androidMinimumVersion: this.amv,
          androidInstallApp: this.installApp,
          iOSBundleId: this.ibi
        };
        for (const key in request) {
          if (Object.prototype.hasOwnProperty.call(request, key)) {
            if (typeof request[key] === "undefined" || request[key] === null) {
              delete request[key];
            }
          }
        }
        return request;
      }
    };
    exports.ActionCodeSettingsBuilder = ActionCodeSettingsBuilder;
  }
});

// ../../app/node_modules/firebase-admin/lib/auth/auth-config.js
var require_auth_config = __commonJS({
  "../../app/node_modules/firebase-admin/lib/auth/auth-config.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.EmailPrivacyAuthConfig = exports.PasswordPolicyAuthConfig = exports.RecaptchaAuthConfig = exports.SmsRegionsAuthConfig = exports.OIDCConfig = exports.SAMLConfig = exports.EmailSignInConfig = exports.validateTestPhoneNumbers = exports.MultiFactorAuthConfig = exports.MAXIMUM_TEST_PHONE_NUMBERS = void 0;
    var validator = require_validator();
    var deep_copy_1 = require_deep_copy();
    var error_1 = require_error();
    exports.MAXIMUM_TEST_PHONE_NUMBERS = 10;
    var AUTH_FACTOR_CLIENT_TO_SERVER_TYPE = {
      phone: "PHONE_SMS"
    };
    var AUTH_FACTOR_SERVER_TO_CLIENT_TYPE = Object.keys(AUTH_FACTOR_CLIENT_TO_SERVER_TYPE).reduce((res, key) => {
      res[AUTH_FACTOR_CLIENT_TO_SERVER_TYPE[key]] = key;
      return res;
    }, {});
    var MultiFactorAuthConfig = class _MultiFactorAuthConfig {
      /**
       * Static method to convert a client side request to a MultiFactorAuthServerConfig.
       * Throws an error if validation fails.
       *
       * @param options - The options object to convert to a server request.
       * @returns The resulting server request.
       * @internal
       */
      static buildServerRequest(options) {
        const request = {};
        _MultiFactorAuthConfig.validate(options);
        if (Object.prototype.hasOwnProperty.call(options, "state")) {
          request.state = options.state;
        }
        if (Object.prototype.hasOwnProperty.call(options, "factorIds")) {
          (options.factorIds || []).forEach((factorId) => {
            if (typeof request.enabledProviders === "undefined") {
              request.enabledProviders = [];
            }
            request.enabledProviders.push(AUTH_FACTOR_CLIENT_TO_SERVER_TYPE[factorId]);
          });
          if (options.factorIds && options.factorIds.length === 0) {
            request.enabledProviders = [];
          }
        }
        if (Object.prototype.hasOwnProperty.call(options, "providerConfigs")) {
          request.providerConfigs = options.providerConfigs;
        }
        return request;
      }
      /**
       * Validates the MultiFactorConfig options object. Throws an error on failure.
       *
       * @param options - The options object to validate.
       */
      static validate(options) {
        const validKeys = {
          state: true,
          factorIds: true,
          providerConfigs: true
        };
        if (!validator.isNonNullObject(options)) {
          throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_CONFIG, '"MultiFactorConfig" must be a non-null object.');
        }
        for (const key in options) {
          if (!(key in validKeys)) {
            throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_CONFIG, `"${key}" is not a valid MultiFactorConfig parameter.`);
          }
        }
        if (typeof options.state !== "undefined" && options.state !== "ENABLED" && options.state !== "DISABLED") {
          throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_CONFIG, '"MultiFactorConfig.state" must be either "ENABLED" or "DISABLED".');
        }
        if (typeof options.factorIds !== "undefined") {
          if (!validator.isArray(options.factorIds)) {
            throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_CONFIG, '"MultiFactorConfig.factorIds" must be an array of valid "AuthFactorTypes".');
          }
          options.factorIds.forEach((factorId) => {
            if (typeof AUTH_FACTOR_CLIENT_TO_SERVER_TYPE[factorId] === "undefined") {
              throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_CONFIG, `"${factorId}" is not a valid "AuthFactorType".`);
            }
          });
        }
        if (typeof options.providerConfigs !== "undefined") {
          if (!validator.isArray(options.providerConfigs)) {
            throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_CONFIG, '"MultiFactorConfig.providerConfigs" must be an array of valid "MultiFactorProviderConfig."');
          }
          options.providerConfigs.forEach((multiFactorProviderConfig) => {
            if (typeof multiFactorProviderConfig === "undefined" || !validator.isObject(multiFactorProviderConfig)) {
              throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_CONFIG, `"${multiFactorProviderConfig}" is not a valid "MultiFactorProviderConfig" type.`);
            }
            const validProviderConfigKeys = {
              state: true,
              totpProviderConfig: true
            };
            for (const key in multiFactorProviderConfig) {
              if (!(key in validProviderConfigKeys)) {
                throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_CONFIG, `"${key}" is not a valid ProviderConfig parameter.`);
              }
            }
            if (typeof multiFactorProviderConfig.state === "undefined" || multiFactorProviderConfig.state !== "ENABLED" && multiFactorProviderConfig.state !== "DISABLED") {
              throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_CONFIG, '"MultiFactorConfig.providerConfigs.state" must be either "ENABLED" or "DISABLED".');
            }
            if (typeof multiFactorProviderConfig.totpProviderConfig === "undefined") {
              throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_CONFIG, '"MultiFactorConfig.providerConfigs.totpProviderConfig" must be defined.');
            }
            const validTotpProviderConfigKeys = {
              adjacentIntervals: true
            };
            for (const key in multiFactorProviderConfig.totpProviderConfig) {
              if (!(key in validTotpProviderConfigKeys)) {
                throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_CONFIG, `"${key}" is not a valid TotpProviderConfig parameter.`);
              }
            }
            const adjIntervals = multiFactorProviderConfig.totpProviderConfig.adjacentIntervals;
            if (typeof adjIntervals !== "undefined" && (!Number.isInteger(adjIntervals) || adjIntervals < 0 || adjIntervals > 10)) {
              throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_ARGUMENT, '"MultiFactorConfig.providerConfigs.totpProviderConfig.adjacentIntervals" must be a valid number between 0 and 10 (both inclusive).');
            }
          });
        }
      }
      /**
       * The MultiFactorAuthConfig constructor.
       *
       * @param response - The server side response used to initialize the
       *     MultiFactorAuthConfig object.
       * @constructor
       * @internal
       */
      constructor(response) {
        if (typeof response.state === "undefined") {
          throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INTERNAL_ERROR, "INTERNAL ASSERT FAILED: Invalid multi-factor configuration response");
        }
        this.state = response.state;
        this.factorIds = [];
        (response.enabledProviders || []).forEach((enabledProvider) => {
          if (typeof AUTH_FACTOR_SERVER_TO_CLIENT_TYPE[enabledProvider] !== "undefined") {
            this.factorIds.push(AUTH_FACTOR_SERVER_TO_CLIENT_TYPE[enabledProvider]);
          }
        });
        this.providerConfigs = [];
        (response.providerConfigs || []).forEach((providerConfig) => {
          if (typeof providerConfig !== "undefined") {
            if (typeof providerConfig.state === "undefined" || typeof providerConfig.totpProviderConfig === "undefined" || typeof providerConfig.totpProviderConfig.adjacentIntervals !== "undefined" && typeof providerConfig.totpProviderConfig.adjacentIntervals !== "number") {
              throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INTERNAL_ERROR, "INTERNAL ASSERT FAILED: Invalid multi-factor configuration response");
            }
            this.providerConfigs.push(providerConfig);
          }
        });
      }
      /** Converts MultiFactorConfig to JSON object
       * @returns The plain object representation of the multi-factor config instance. */
      toJSON() {
        return {
          state: this.state,
          factorIds: this.factorIds,
          providerConfigs: this.providerConfigs
        };
      }
    };
    exports.MultiFactorAuthConfig = MultiFactorAuthConfig;
    function validateTestPhoneNumbers(testPhoneNumbers) {
      if (!validator.isObject(testPhoneNumbers)) {
        throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_ARGUMENT, '"testPhoneNumbers" must be a map of phone number / code pairs.');
      }
      if (Object.keys(testPhoneNumbers).length > exports.MAXIMUM_TEST_PHONE_NUMBERS) {
        throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.MAXIMUM_TEST_PHONE_NUMBER_EXCEEDED);
      }
      for (const phoneNumber in testPhoneNumbers) {
        if (!validator.isPhoneNumber(phoneNumber)) {
          throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_TESTING_PHONE_NUMBER, `"${phoneNumber}" is not a valid E.164 standard compliant phone number.`);
        }
        if (!validator.isString(testPhoneNumbers[phoneNumber]) || !/^[\d]{6}$/.test(testPhoneNumbers[phoneNumber])) {
          throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_TESTING_PHONE_NUMBER, `"${testPhoneNumbers[phoneNumber]}" is not a valid 6 digit code string.`);
        }
      }
    }
    exports.validateTestPhoneNumbers = validateTestPhoneNumbers;
    var EmailSignInConfig = class _EmailSignInConfig {
      /**
       * Static method to convert a client side request to a EmailSignInConfigServerRequest.
       * Throws an error if validation fails.
       *
       * @param options - The options object to convert to a server request.
       * @returns The resulting server request.
       * @internal
       */
      static buildServerRequest(options) {
        const request = {};
        _EmailSignInConfig.validate(options);
        if (Object.prototype.hasOwnProperty.call(options, "enabled")) {
          request.allowPasswordSignup = options.enabled;
        }
        if (Object.prototype.hasOwnProperty.call(options, "passwordRequired")) {
          request.enableEmailLinkSignin = !options.passwordRequired;
        }
        return request;
      }
      /**
       * Validates the EmailSignInConfig options object. Throws an error on failure.
       *
       * @param options - The options object to validate.
       */
      static validate(options) {
        const validKeys = {
          enabled: true,
          passwordRequired: true
        };
        if (!validator.isNonNullObject(options)) {
          throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_ARGUMENT, '"EmailSignInConfig" must be a non-null object.');
        }
        for (const key in options) {
          if (!(key in validKeys)) {
            throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_ARGUMENT, `"${key}" is not a valid EmailSignInConfig parameter.`);
          }
        }
        if (typeof options.enabled !== "undefined" && !validator.isBoolean(options.enabled)) {
          throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_ARGUMENT, '"EmailSignInConfig.enabled" must be a boolean.');
        }
        if (typeof options.passwordRequired !== "undefined" && !validator.isBoolean(options.passwordRequired)) {
          throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_ARGUMENT, '"EmailSignInConfig.passwordRequired" must be a boolean.');
        }
      }
      /**
       * The EmailSignInConfig constructor.
       *
       * @param response - The server side response used to initialize the
       *     EmailSignInConfig object.
       * @constructor
       */
      constructor(response) {
        if (typeof response.allowPasswordSignup === "undefined") {
          throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INTERNAL_ERROR, "INTERNAL ASSERT FAILED: Invalid email sign-in configuration response");
        }
        this.enabled = response.allowPasswordSignup;
        this.passwordRequired = !response.enableEmailLinkSignin;
      }
      /** @returns The plain object representation of the email sign-in config. */
      toJSON() {
        return {
          enabled: this.enabled,
          passwordRequired: this.passwordRequired
        };
      }
    };
    exports.EmailSignInConfig = EmailSignInConfig;
    var SAMLConfig = class _SAMLConfig {
      /**
       * Converts a client side request to a SAMLConfigServerRequest which is the format
       * accepted by the backend server.
       * Throws an error if validation fails. If the request is not a SAMLConfig request,
       * returns null.
       *
       * @param options - The options object to convert to a server request.
       * @param ignoreMissingFields - Whether to ignore missing fields.
       * @returns The resulting server request or null if not valid.
       */
      static buildServerRequest(options, ignoreMissingFields = false) {
        const makeRequest = validator.isNonNullObject(options) && (options.providerId || ignoreMissingFields);
        if (!makeRequest) {
          return null;
        }
        const request = {};
        _SAMLConfig.validate(options, ignoreMissingFields);
        request.enabled = options.enabled;
        request.displayName = options.displayName;
        if (options.idpEntityId || options.ssoURL || options.x509Certificates) {
          request.idpConfig = {
            idpEntityId: options.idpEntityId,
            ssoUrl: options.ssoURL,
            signRequest: options.enableRequestSigning,
            idpCertificates: typeof options.x509Certificates === "undefined" ? void 0 : []
          };
          if (options.x509Certificates) {
            for (const cert2 of options.x509Certificates || []) {
              request.idpConfig.idpCertificates.push({ x509Certificate: cert2 });
            }
          }
        }
        if (options.callbackURL || options.rpEntityId) {
          request.spConfig = {
            spEntityId: options.rpEntityId,
            callbackUri: options.callbackURL
          };
        }
        return request;
      }
      /**
       * Returns the provider ID corresponding to the resource name if available.
       *
       * @param resourceName - The server side resource name.
       * @returns The provider ID corresponding to the resource, null otherwise.
       */
      static getProviderIdFromResourceName(resourceName) {
        const matchProviderRes = resourceName.match(/\/inboundSamlConfigs\/(saml\..*)$/);
        if (!matchProviderRes || matchProviderRes.length < 2) {
          return null;
        }
        return matchProviderRes[1];
      }
      /**
       * @param providerId - The provider ID to check.
       * @returns Whether the provider ID corresponds to a SAML provider.
       */
      static isProviderId(providerId) {
        return validator.isNonEmptyString(providerId) && providerId.indexOf("saml.") === 0;
      }
      /**
       * Validates the SAMLConfig options object. Throws an error on failure.
       *
       * @param options - The options object to validate.
       * @param ignoreMissingFields - Whether to ignore missing fields.
       */
      static validate(options, ignoreMissingFields = false) {
        const validKeys = {
          enabled: true,
          displayName: true,
          providerId: true,
          idpEntityId: true,
          ssoURL: true,
          x509Certificates: true,
          rpEntityId: true,
          callbackURL: true,
          enableRequestSigning: true
        };
        if (!validator.isNonNullObject(options)) {
          throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_CONFIG, '"SAMLAuthProviderConfig" must be a valid non-null object.');
        }
        for (const key in options) {
          if (!(key in validKeys)) {
            throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_CONFIG, `"${key}" is not a valid SAML config parameter.`);
          }
        }
        if (validator.isNonEmptyString(options.providerId)) {
          if (options.providerId.indexOf("saml.") !== 0) {
            throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_PROVIDER_ID, '"SAMLAuthProviderConfig.providerId" must be a valid non-empty string prefixed with "saml.".');
          }
        } else if (!ignoreMissingFields) {
          throw new error_1.FirebaseAuthError(!options.providerId ? error_1.AuthClientErrorCode.MISSING_PROVIDER_ID : error_1.AuthClientErrorCode.INVALID_PROVIDER_ID, '"SAMLAuthProviderConfig.providerId" must be a valid non-empty string prefixed with "saml.".');
        }
        if (!(ignoreMissingFields && typeof options.idpEntityId === "undefined") && !validator.isNonEmptyString(options.idpEntityId)) {
          throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_CONFIG, '"SAMLAuthProviderConfig.idpEntityId" must be a valid non-empty string.');
        }
        if (!(ignoreMissingFields && typeof options.ssoURL === "undefined") && !validator.isURL(options.ssoURL)) {
          throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_CONFIG, '"SAMLAuthProviderConfig.ssoURL" must be a valid URL string.');
        }
        if (!(ignoreMissingFields && typeof options.rpEntityId === "undefined") && !validator.isNonEmptyString(options.rpEntityId)) {
          throw new error_1.FirebaseAuthError(!options.rpEntityId ? error_1.AuthClientErrorCode.MISSING_SAML_RELYING_PARTY_CONFIG : error_1.AuthClientErrorCode.INVALID_CONFIG, '"SAMLAuthProviderConfig.rpEntityId" must be a valid non-empty string.');
        }
        if (!(ignoreMissingFields && typeof options.callbackURL === "undefined") && !validator.isURL(options.callbackURL)) {
          throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_CONFIG, '"SAMLAuthProviderConfig.callbackURL" must be a valid URL string.');
        }
        if (!(ignoreMissingFields && typeof options.x509Certificates === "undefined") && !validator.isArray(options.x509Certificates)) {
          throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_CONFIG, '"SAMLAuthProviderConfig.x509Certificates" must be a valid array of X509 certificate strings.');
        }
        (options.x509Certificates || []).forEach((cert2) => {
          if (!validator.isNonEmptyString(cert2)) {
            throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_CONFIG, '"SAMLAuthProviderConfig.x509Certificates" must be a valid array of X509 certificate strings.');
          }
        });
        if (typeof options.enableRequestSigning !== "undefined" && !validator.isBoolean(options.enableRequestSigning)) {
          throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_CONFIG, '"SAMLAuthProviderConfig.enableRequestSigning" must be a boolean.');
        }
        if (typeof options.enabled !== "undefined" && !validator.isBoolean(options.enabled)) {
          throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_CONFIG, '"SAMLAuthProviderConfig.enabled" must be a boolean.');
        }
        if (typeof options.displayName !== "undefined" && !validator.isString(options.displayName)) {
          throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_CONFIG, '"SAMLAuthProviderConfig.displayName" must be a valid string.');
        }
      }
      /**
       * The SAMLConfig constructor.
       *
       * @param response - The server side response used to initialize the SAMLConfig object.
       * @constructor
       */
      constructor(response) {
        if (!response || !response.idpConfig || !response.idpConfig.idpEntityId || !response.idpConfig.ssoUrl || !response.spConfig || !response.spConfig.spEntityId || !response.name || !(validator.isString(response.name) && _SAMLConfig.getProviderIdFromResourceName(response.name))) {
          throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INTERNAL_ERROR, "INTERNAL ASSERT FAILED: Invalid SAML configuration response");
        }
        const providerId = _SAMLConfig.getProviderIdFromResourceName(response.name);
        if (!providerId) {
          throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INTERNAL_ERROR, "INTERNAL ASSERT FAILED: Invalid SAML configuration response");
        }
        this.providerId = providerId;
        this.rpEntityId = response.spConfig.spEntityId;
        this.callbackURL = response.spConfig.callbackUri;
        this.idpEntityId = response.idpConfig.idpEntityId;
        this.ssoURL = response.idpConfig.ssoUrl;
        this.enableRequestSigning = !!response.idpConfig.signRequest;
        const x509Certificates = [];
        for (const cert2 of response.idpConfig.idpCertificates || []) {
          if (cert2.x509Certificate) {
            x509Certificates.push(cert2.x509Certificate);
          }
        }
        this.x509Certificates = x509Certificates;
        this.enabled = !!response.enabled;
        this.displayName = response.displayName;
      }
      /** @returns The plain object representation of the SAMLConfig. */
      toJSON() {
        return {
          enabled: this.enabled,
          displayName: this.displayName,
          providerId: this.providerId,
          idpEntityId: this.idpEntityId,
          ssoURL: this.ssoURL,
          x509Certificates: (0, deep_copy_1.deepCopy)(this.x509Certificates),
          rpEntityId: this.rpEntityId,
          callbackURL: this.callbackURL,
          enableRequestSigning: this.enableRequestSigning
        };
      }
    };
    exports.SAMLConfig = SAMLConfig;
    var OIDCConfig = class _OIDCConfig {
      /**
       * Converts a client side request to a OIDCConfigServerRequest which is the format
       * accepted by the backend server.
       * Throws an error if validation fails. If the request is not a OIDCConfig request,
       * returns null.
       *
       * @param options - The options object to convert to a server request.
       * @param ignoreMissingFields - Whether to ignore missing fields.
       * @returns The resulting server request or null if not valid.
       */
      static buildServerRequest(options, ignoreMissingFields = false) {
        const makeRequest = validator.isNonNullObject(options) && (options.providerId || ignoreMissingFields);
        if (!makeRequest) {
          return null;
        }
        const request = {};
        _OIDCConfig.validate(options, ignoreMissingFields);
        request.enabled = options.enabled;
        request.displayName = options.displayName;
        request.issuer = options.issuer;
        request.clientId = options.clientId;
        if (typeof options.clientSecret !== "undefined") {
          request.clientSecret = options.clientSecret;
        }
        if (typeof options.responseType !== "undefined") {
          request.responseType = options.responseType;
        }
        return request;
      }
      /**
       * Returns the provider ID corresponding to the resource name if available.
       *
       * @param resourceName - The server side resource name
       * @returns The provider ID corresponding to the resource, null otherwise.
       */
      static getProviderIdFromResourceName(resourceName) {
        const matchProviderRes = resourceName.match(/\/oauthIdpConfigs\/(oidc\..*)$/);
        if (!matchProviderRes || matchProviderRes.length < 2) {
          return null;
        }
        return matchProviderRes[1];
      }
      /**
       * @param providerId - The provider ID to check.
       * @returns Whether the provider ID corresponds to an OIDC provider.
       */
      static isProviderId(providerId) {
        return validator.isNonEmptyString(providerId) && providerId.indexOf("oidc.") === 0;
      }
      /**
       * Validates the OIDCConfig options object. Throws an error on failure.
       *
       * @param options - The options object to validate.
       * @param ignoreMissingFields - Whether to ignore missing fields.
       */
      static validate(options, ignoreMissingFields = false) {
        const validKeys = {
          enabled: true,
          displayName: true,
          providerId: true,
          clientId: true,
          issuer: true,
          clientSecret: true,
          responseType: true
        };
        const validResponseTypes = {
          idToken: true,
          code: true
        };
        if (!validator.isNonNullObject(options)) {
          throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_CONFIG, '"OIDCAuthProviderConfig" must be a valid non-null object.');
        }
        for (const key in options) {
          if (!(key in validKeys)) {
            throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_CONFIG, `"${key}" is not a valid OIDC config parameter.`);
          }
        }
        if (validator.isNonEmptyString(options.providerId)) {
          if (options.providerId.indexOf("oidc.") !== 0) {
            throw new error_1.FirebaseAuthError(!options.providerId ? error_1.AuthClientErrorCode.MISSING_PROVIDER_ID : error_1.AuthClientErrorCode.INVALID_PROVIDER_ID, '"OIDCAuthProviderConfig.providerId" must be a valid non-empty string prefixed with "oidc.".');
          }
        } else if (!ignoreMissingFields) {
          throw new error_1.FirebaseAuthError(!options.providerId ? error_1.AuthClientErrorCode.MISSING_PROVIDER_ID : error_1.AuthClientErrorCode.INVALID_PROVIDER_ID, '"OIDCAuthProviderConfig.providerId" must be a valid non-empty string prefixed with "oidc.".');
        }
        if (!(ignoreMissingFields && typeof options.clientId === "undefined") && !validator.isNonEmptyString(options.clientId)) {
          throw new error_1.FirebaseAuthError(!options.clientId ? error_1.AuthClientErrorCode.MISSING_OAUTH_CLIENT_ID : error_1.AuthClientErrorCode.INVALID_OAUTH_CLIENT_ID, '"OIDCAuthProviderConfig.clientId" must be a valid non-empty string.');
        }
        if (!(ignoreMissingFields && typeof options.issuer === "undefined") && !validator.isURL(options.issuer)) {
          throw new error_1.FirebaseAuthError(!options.issuer ? error_1.AuthClientErrorCode.MISSING_ISSUER : error_1.AuthClientErrorCode.INVALID_CONFIG, '"OIDCAuthProviderConfig.issuer" must be a valid URL string.');
        }
        if (typeof options.enabled !== "undefined" && !validator.isBoolean(options.enabled)) {
          throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_CONFIG, '"OIDCAuthProviderConfig.enabled" must be a boolean.');
        }
        if (typeof options.displayName !== "undefined" && !validator.isString(options.displayName)) {
          throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_CONFIG, '"OIDCAuthProviderConfig.displayName" must be a valid string.');
        }
        if (typeof options.clientSecret !== "undefined" && !validator.isNonEmptyString(options.clientSecret)) {
          throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_CONFIG, '"OIDCAuthProviderConfig.clientSecret" must be a valid string.');
        }
        if (validator.isNonNullObject(options.responseType) && typeof options.responseType !== "undefined") {
          Object.keys(options.responseType).forEach((key) => {
            if (!(key in validResponseTypes)) {
              throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_CONFIG, `"${key}" is not a valid OAuthResponseType parameter.`);
            }
          });
          const idToken = options.responseType.idToken;
          if (typeof idToken !== "undefined" && !validator.isBoolean(idToken)) {
            throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_ARGUMENT, '"OIDCAuthProviderConfig.responseType.idToken" must be a boolean.');
          }
          const code = options.responseType.code;
          if (typeof code !== "undefined") {
            if (!validator.isBoolean(code)) {
              throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_ARGUMENT, '"OIDCAuthProviderConfig.responseType.code" must be a boolean.');
            }
            if (code && typeof options.clientSecret === "undefined") {
              throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.MISSING_OAUTH_CLIENT_SECRET, "The OAuth configuration client secret is required to enable OIDC code flow.");
            }
          }
          const allKeys = Object.keys(options.responseType).length;
          const enabledCount = Object.values(options.responseType).filter(Boolean).length;
          if (allKeys > 1 && enabledCount !== 1) {
            throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_OAUTH_RESPONSETYPE, "Only exactly one OAuth responseType should be set to true.");
          }
        }
      }
      /**
       * The OIDCConfig constructor.
       *
       * @param response - The server side response used to initialize the OIDCConfig object.
       * @constructor
       */
      constructor(response) {
        if (!response || !response.issuer || !response.clientId || !response.name || !(validator.isString(response.name) && _OIDCConfig.getProviderIdFromResourceName(response.name))) {
          throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INTERNAL_ERROR, "INTERNAL ASSERT FAILED: Invalid OIDC configuration response");
        }
        const providerId = _OIDCConfig.getProviderIdFromResourceName(response.name);
        if (!providerId) {
          throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INTERNAL_ERROR, "INTERNAL ASSERT FAILED: Invalid SAML configuration response");
        }
        this.providerId = providerId;
        this.clientId = response.clientId;
        this.issuer = response.issuer;
        this.enabled = !!response.enabled;
        this.displayName = response.displayName;
        if (typeof response.clientSecret !== "undefined") {
          this.clientSecret = response.clientSecret;
        }
        if (typeof response.responseType !== "undefined") {
          this.responseType = response.responseType;
        }
      }
      /** @returns The plain object representation of the OIDCConfig. */
      toJSON() {
        return {
          enabled: this.enabled,
          displayName: this.displayName,
          providerId: this.providerId,
          issuer: this.issuer,
          clientId: this.clientId,
          clientSecret: (0, deep_copy_1.deepCopy)(this.clientSecret),
          responseType: (0, deep_copy_1.deepCopy)(this.responseType)
        };
      }
    };
    exports.OIDCConfig = OIDCConfig;
    var SmsRegionsAuthConfig = class {
      static validate(options) {
        if (!validator.isNonNullObject(options)) {
          throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_CONFIG, '"SmsRegionConfig" must be a non-null object.');
        }
        const validKeys = {
          allowlistOnly: true,
          allowByDefault: true
        };
        for (const key in options) {
          if (!(key in validKeys)) {
            throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_CONFIG, `"${key}" is not a valid SmsRegionConfig parameter.`);
          }
        }
        if (typeof options.allowByDefault !== "undefined" && typeof options.allowlistOnly !== "undefined") {
          throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_CONFIG, 'SmsRegionConfig cannot have both "allowByDefault" and "allowlistOnly" parameters.');
        }
        if (typeof options.allowByDefault !== "undefined") {
          const allowByDefaultValidKeys = {
            disallowedRegions: true
          };
          for (const key in options.allowByDefault) {
            if (!(key in allowByDefaultValidKeys)) {
              throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_CONFIG, `"${key}" is not a valid SmsRegionConfig.allowByDefault parameter.`);
            }
          }
          if (typeof options.allowByDefault.disallowedRegions !== "undefined" && !validator.isArray(options.allowByDefault.disallowedRegions)) {
            throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_CONFIG, '"SmsRegionConfig.allowByDefault.disallowedRegions" must be a valid string array.');
          }
        }
        if (typeof options.allowlistOnly !== "undefined") {
          const allowListOnlyValidKeys = {
            allowedRegions: true
          };
          for (const key in options.allowlistOnly) {
            if (!(key in allowListOnlyValidKeys)) {
              throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_CONFIG, `"${key}" is not a valid SmsRegionConfig.allowlistOnly parameter.`);
            }
          }
          if (typeof options.allowlistOnly.allowedRegions !== "undefined" && !validator.isArray(options.allowlistOnly.allowedRegions)) {
            throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_CONFIG, '"SmsRegionConfig.allowlistOnly.allowedRegions" must be a valid string array.');
          }
        }
      }
    };
    exports.SmsRegionsAuthConfig = SmsRegionsAuthConfig;
    var RecaptchaAuthConfig = class _RecaptchaAuthConfig {
      /**
       * The RecaptchaAuthConfig constructor.
       *
       * @param response - The server side response used to initialize the
       *     RecaptchaAuthConfig object.
       * @constructor
       * @internal
       */
      constructor(response) {
        const filteredResponse = Object.fromEntries(Object.entries(response).filter(([, value]) => value !== void 0));
        if (filteredResponse.tollFraudManagedRules !== void 0) {
          this.smsTollFraudManagedRules = filteredResponse.tollFraudManagedRules;
          delete filteredResponse.tollFraudManagedRules;
        }
        Object.assign(this, filteredResponse);
      }
      /**
       * Builds a server request object from the client-side RecaptchaConfig.
       * Converts client-side fields to their server-side equivalents.
       *
       * @param options - The client-side RecaptchaConfig object.
       * @returns The server-side RecaptchaAuthServerConfig object.
       */
      static buildServerRequest(options) {
        _RecaptchaAuthConfig.validate(options);
        const request = {};
        if (typeof options.emailPasswordEnforcementState !== "undefined") {
          request.emailPasswordEnforcementState = options.emailPasswordEnforcementState;
        }
        if (typeof options.phoneEnforcementState !== "undefined") {
          request.phoneEnforcementState = options.phoneEnforcementState;
        }
        if (typeof options.managedRules !== "undefined") {
          request.managedRules = options.managedRules;
        }
        if (typeof options.recaptchaKeys !== "undefined") {
          request.recaptchaKeys = options.recaptchaKeys;
        }
        if (typeof options.useAccountDefender !== "undefined") {
          request.useAccountDefender = options.useAccountDefender;
        }
        if (typeof options.useSmsBotScore !== "undefined") {
          request.useSmsBotScore = options.useSmsBotScore;
        }
        if (typeof options.useSmsTollFraudProtection !== "undefined") {
          request.useSmsTollFraudProtection = options.useSmsTollFraudProtection;
        }
        if (typeof options.smsTollFraudManagedRules !== "undefined") {
          request.tollFraudManagedRules = options.smsTollFraudManagedRules;
        }
        return request;
      }
      /**
       * Validates the RecaptchaConfig options object. Throws an error on failure.
       * @param options - The options object to validate.
       */
      static validate(options) {
        const validKeys = {
          emailPasswordEnforcementState: true,
          phoneEnforcementState: true,
          managedRules: true,
          recaptchaKeys: true,
          useAccountDefender: true,
          useSmsBotScore: true,
          useSmsTollFraudProtection: true,
          smsTollFraudManagedRules: true
        };
        if (!validator.isNonNullObject(options)) {
          throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_CONFIG, '"RecaptchaConfig" must be a non-null object.');
        }
        for (const key in options) {
          if (!(key in validKeys)) {
            throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_CONFIG, `"${key}" is not a valid RecaptchaConfig parameter.`);
          }
        }
        if (typeof options.emailPasswordEnforcementState !== "undefined") {
          if (!validator.isNonEmptyString(options.emailPasswordEnforcementState)) {
            throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_ARGUMENT, '"RecaptchaConfig.emailPasswordEnforcementState" must be a valid non-empty string.');
          }
          if (options.emailPasswordEnforcementState !== "OFF" && options.emailPasswordEnforcementState !== "AUDIT" && options.emailPasswordEnforcementState !== "ENFORCE") {
            throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_CONFIG, '"RecaptchaConfig.emailPasswordEnforcementState" must be either "OFF", "AUDIT" or "ENFORCE".');
          }
        }
        if (typeof options.phoneEnforcementState !== "undefined") {
          if (!validator.isNonEmptyString(options.phoneEnforcementState)) {
            throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_ARGUMENT, '"RecaptchaConfig.phoneEnforcementState" must be a valid non-empty string.');
          }
          if (options.phoneEnforcementState !== "OFF" && options.phoneEnforcementState !== "AUDIT" && options.phoneEnforcementState !== "ENFORCE") {
            throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_CONFIG, '"RecaptchaConfig.phoneEnforcementState" must be either "OFF", "AUDIT" or "ENFORCE".');
          }
        }
        if (typeof options.managedRules !== "undefined") {
          if (!validator.isArray(options.managedRules)) {
            throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_CONFIG, '"RecaptchaConfig.managedRules" must be an array of valid "RecaptchaManagedRule".');
          }
          options.managedRules.forEach((managedRule) => {
            _RecaptchaAuthConfig.validateManagedRule(managedRule);
          });
        }
        if (typeof options.useAccountDefender !== "undefined") {
          if (!validator.isBoolean(options.useAccountDefender)) {
            throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_CONFIG, '"RecaptchaConfig.useAccountDefender" must be a boolean value".');
          }
        }
        if (typeof options.useSmsBotScore !== "undefined") {
          if (!validator.isBoolean(options.useSmsBotScore)) {
            throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_CONFIG, '"RecaptchaConfig.useSmsBotScore" must be a boolean value".');
          }
        }
        if (typeof options.useSmsTollFraudProtection !== "undefined") {
          if (!validator.isBoolean(options.useSmsTollFraudProtection)) {
            throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_CONFIG, '"RecaptchaConfig.useSmsTollFraudProtection" must be a boolean value".');
          }
        }
        if (typeof options.smsTollFraudManagedRules !== "undefined") {
          if (!validator.isArray(options.smsTollFraudManagedRules)) {
            throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_CONFIG, '"RecaptchaConfig.smsTollFraudManagedRules" must be an array of valid "RecaptchaTollFraudManagedRule".');
          }
          options.smsTollFraudManagedRules.forEach((tollFraudManagedRule) => {
            _RecaptchaAuthConfig.validateTollFraudManagedRule(tollFraudManagedRule);
          });
        }
      }
      /**
       * Validate each element in ManagedRule array
       * @param options - The options object to validate.
       */
      static validateManagedRule(options) {
        const validKeys = {
          endScore: true,
          action: true
        };
        if (!validator.isNonNullObject(options)) {
          throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_CONFIG, '"RecaptchaManagedRule" must be a non-null object.');
        }
        for (const key in options) {
          if (!(key in validKeys)) {
            throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_CONFIG, `"${key}" is not a valid RecaptchaManagedRule parameter.`);
          }
        }
        if (typeof options.action !== "undefined" && options.action !== "BLOCK") {
          throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_CONFIG, '"RecaptchaManagedRule.action" must be "BLOCK".');
        }
      }
      /**
       * Validate each element in TollFraudManagedRule array
       * @param options - The options object to validate.
       */
      static validateTollFraudManagedRule(options) {
        const validKeys = {
          startScore: true,
          action: true
        };
        if (!validator.isNonNullObject(options)) {
          throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_CONFIG, '"RecaptchaTollFraudManagedRule" must be a non-null object.');
        }
        for (const key in options) {
          if (!(key in validKeys)) {
            throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_CONFIG, `"${key}" is not a valid RecaptchaTollFraudManagedRule parameter.`);
          }
        }
        if (typeof options.action !== "undefined" && options.action !== "BLOCK") {
          throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_CONFIG, '"RecaptchaTollFraudManagedRule.action" must be "BLOCK".');
        }
      }
    };
    exports.RecaptchaAuthConfig = RecaptchaAuthConfig;
    var PasswordPolicyAuthConfig = class _PasswordPolicyAuthConfig {
      /**
       * Static method to convert a client side request to a PasswordPolicyAuthServerConfig.
       * Throws an error if validation fails.
       *
       * @param options - The options object to convert to a server request.
       * @returns The resulting server request.
       * @internal
       */
      static buildServerRequest(options) {
        const request = {};
        _PasswordPolicyAuthConfig.validate(options);
        if (Object.prototype.hasOwnProperty.call(options, "enforcementState")) {
          request.passwordPolicyEnforcementState = options.enforcementState;
        }
        request.forceUpgradeOnSignin = false;
        if (Object.prototype.hasOwnProperty.call(options, "forceUpgradeOnSignin")) {
          request.forceUpgradeOnSignin = options.forceUpgradeOnSignin;
        }
        const constraintsRequest = {
          containsUppercaseCharacter: false,
          containsLowercaseCharacter: false,
          containsNonAlphanumericCharacter: false,
          containsNumericCharacter: false,
          minPasswordLength: 6,
          maxPasswordLength: 4096
        };
        request.passwordPolicyVersions = [];
        if (Object.prototype.hasOwnProperty.call(options, "constraints")) {
          if (options) {
            if (options.constraints?.requireUppercase !== void 0) {
              constraintsRequest.containsUppercaseCharacter = options.constraints.requireUppercase;
            }
            if (options.constraints?.requireLowercase !== void 0) {
              constraintsRequest.containsLowercaseCharacter = options.constraints.requireLowercase;
            }
            if (options.constraints?.requireNonAlphanumeric !== void 0) {
              constraintsRequest.containsNonAlphanumericCharacter = options.constraints.requireNonAlphanumeric;
            }
            if (options.constraints?.requireNumeric !== void 0) {
              constraintsRequest.containsNumericCharacter = options.constraints.requireNumeric;
            }
            if (options.constraints?.minLength !== void 0) {
              constraintsRequest.minPasswordLength = options.constraints.minLength;
            }
            if (options.constraints?.maxLength !== void 0) {
              constraintsRequest.maxPasswordLength = options.constraints.maxLength;
            }
          }
        }
        request.passwordPolicyVersions.push({ customStrengthOptions: constraintsRequest });
        return request;
      }
      /**
       * Validates the PasswordPolicyConfig options object. Throws an error on failure.
       *
       * @param options - The options object to validate.
       * @internal
       */
      static validate(options) {
        const validKeys = {
          enforcementState: true,
          forceUpgradeOnSignin: true,
          constraints: true
        };
        if (!validator.isNonNullObject(options)) {
          throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_CONFIG, '"PasswordPolicyConfig" must be a non-null object.');
        }
        for (const key in options) {
          if (!(key in validKeys)) {
            throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_CONFIG, `"${key}" is not a valid PasswordPolicyConfig parameter.`);
          }
        }
        if (typeof options.enforcementState === "undefined" || !(options.enforcementState === "ENFORCE" || options.enforcementState === "OFF")) {
          throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_CONFIG, '"PasswordPolicyConfig.enforcementState" must be either "ENFORCE" or "OFF".');
        }
        if (typeof options.forceUpgradeOnSignin !== "undefined") {
          if (!validator.isBoolean(options.forceUpgradeOnSignin)) {
            throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_CONFIG, '"PasswordPolicyConfig.forceUpgradeOnSignin" must be a boolean.');
          }
        }
        if (typeof options.constraints !== "undefined") {
          if (options.enforcementState === "ENFORCE" && !validator.isNonNullObject(options.constraints)) {
            throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_CONFIG, '"PasswordPolicyConfig.constraints" must be a non-empty object.');
          }
          const validCharKeys = {
            requireUppercase: true,
            requireLowercase: true,
            requireNumeric: true,
            requireNonAlphanumeric: true,
            minLength: true,
            maxLength: true
          };
          for (const key in options.constraints) {
            if (!(key in validCharKeys)) {
              throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_CONFIG, `"${key}" is not a valid PasswordPolicyConfig.constraints parameter.`);
            }
          }
          if (typeof options.constraints.requireUppercase !== "undefined" && !validator.isBoolean(options.constraints.requireUppercase)) {
            throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_CONFIG, '"PasswordPolicyConfig.constraints.requireUppercase" must be a boolean.');
          }
          if (typeof options.constraints.requireLowercase !== "undefined" && !validator.isBoolean(options.constraints.requireLowercase)) {
            throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_CONFIG, '"PasswordPolicyConfig.constraints.requireLowercase" must be a boolean.');
          }
          if (typeof options.constraints.requireNonAlphanumeric !== "undefined" && !validator.isBoolean(options.constraints.requireNonAlphanumeric)) {
            throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_CONFIG, '"PasswordPolicyConfig.constraints.requireNonAlphanumeric" must be a boolean.');
          }
          if (typeof options.constraints.requireNumeric !== "undefined" && !validator.isBoolean(options.constraints.requireNumeric)) {
            throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_CONFIG, '"PasswordPolicyConfig.constraints.requireNumeric" must be a boolean.');
          }
          if (typeof options.constraints.minLength === "undefined") {
            options.constraints.minLength = 6;
          } else if (!validator.isNumber(options.constraints.minLength)) {
            throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_CONFIG, '"PasswordPolicyConfig.constraints.minLength" must be a number.');
          } else {
            if (!(options.constraints.minLength >= 6 && options.constraints.minLength <= 30)) {
              throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_CONFIG, '"PasswordPolicyConfig.constraints.minLength" must be an integer between 6 and 30, inclusive.');
            }
          }
          if (typeof options.constraints.maxLength === "undefined") {
            options.constraints.maxLength = 4096;
          } else if (!validator.isNumber(options.constraints.maxLength)) {
            throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_CONFIG, '"PasswordPolicyConfig.constraints.maxLength" must be a number.');
          } else {
            if (!(options.constraints.maxLength >= options.constraints.minLength && options.constraints.maxLength <= 4096)) {
              throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_CONFIG, '"PasswordPolicyConfig.constraints.maxLength" must be greater than or equal to minLength and at max 4096.');
            }
          }
        } else {
          if (options.enforcementState === "ENFORCE") {
            throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_CONFIG, '"PasswordPolicyConfig.constraints" must be defined.');
          }
        }
      }
      /**
       * The PasswordPolicyAuthConfig constructor.
       *
       * @param response - The server side response used to initialize the
       *     PasswordPolicyAuthConfig object.
       * @constructor
       * @internal
       */
      constructor(response) {
        if (typeof response.passwordPolicyEnforcementState === "undefined") {
          throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INTERNAL_ERROR, "INTERNAL ASSERT FAILED: Invalid password policy configuration response");
        }
        this.enforcementState = response.passwordPolicyEnforcementState;
        let constraintsResponse = {};
        if (typeof response.passwordPolicyVersions !== "undefined") {
          (response.passwordPolicyVersions || []).forEach((policyVersion) => {
            constraintsResponse = {
              requireLowercase: policyVersion.customStrengthOptions?.containsLowercaseCharacter,
              requireUppercase: policyVersion.customStrengthOptions?.containsUppercaseCharacter,
              requireNonAlphanumeric: policyVersion.customStrengthOptions?.containsNonAlphanumericCharacter,
              requireNumeric: policyVersion.customStrengthOptions?.containsNumericCharacter,
              minLength: policyVersion.customStrengthOptions?.minPasswordLength,
              maxLength: policyVersion.customStrengthOptions?.maxPasswordLength
            };
          });
        }
        this.constraints = constraintsResponse;
        this.forceUpgradeOnSignin = response.forceUpgradeOnSignin ? true : false;
      }
    };
    exports.PasswordPolicyAuthConfig = PasswordPolicyAuthConfig;
    var EmailPrivacyAuthConfig = class {
      static validate(options) {
        if (!validator.isNonNullObject(options)) {
          throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_CONFIG, '"EmailPrivacyConfig" must be a non-null object.');
        }
        const validKeys = {
          enableImprovedEmailPrivacy: true
        };
        for (const key in options) {
          if (!(key in validKeys)) {
            throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_CONFIG, `"${key}" is not a valid "EmailPrivacyConfig" parameter.`);
          }
        }
        if (typeof options.enableImprovedEmailPrivacy !== "undefined" && !validator.isBoolean(options.enableImprovedEmailPrivacy)) {
          throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_CONFIG, '"EmailPrivacyConfig.enableImprovedEmailPrivacy" must be a valid boolean value.');
        }
      }
    };
    exports.EmailPrivacyAuthConfig = EmailPrivacyAuthConfig;
  }
});

// ../../app/node_modules/firebase-admin/lib/auth/tenant.js
var require_tenant = __commonJS({
  "../../app/node_modules/firebase-admin/lib/auth/tenant.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.Tenant = void 0;
    var validator = require_validator();
    var deep_copy_1 = require_deep_copy();
    var error_1 = require_error();
    var auth_config_1 = require_auth_config();
    var Tenant = class _Tenant {
      /**
       * Builds the corresponding server request for a TenantOptions object.
       *
       * @param tenantOptions - The properties to convert to a server request.
       * @param createRequest - Whether this is a create request.
       * @returns The equivalent server request.
       *
       * @internal
       */
      static buildServerRequest(tenantOptions, createRequest) {
        _Tenant.validate(tenantOptions, createRequest);
        let request = {};
        if (typeof tenantOptions.emailSignInConfig !== "undefined") {
          request = auth_config_1.EmailSignInConfig.buildServerRequest(tenantOptions.emailSignInConfig);
        }
        if (typeof tenantOptions.displayName !== "undefined") {
          request.displayName = tenantOptions.displayName;
        }
        if (typeof tenantOptions.anonymousSignInEnabled !== "undefined") {
          request.enableAnonymousUser = tenantOptions.anonymousSignInEnabled;
        }
        if (typeof tenantOptions.multiFactorConfig !== "undefined") {
          request.mfaConfig = auth_config_1.MultiFactorAuthConfig.buildServerRequest(tenantOptions.multiFactorConfig);
        }
        if (typeof tenantOptions.testPhoneNumbers !== "undefined") {
          request.testPhoneNumbers = tenantOptions.testPhoneNumbers ?? {};
        }
        if (typeof tenantOptions.smsRegionConfig !== "undefined") {
          request.smsRegionConfig = tenantOptions.smsRegionConfig;
        }
        if (typeof tenantOptions.recaptchaConfig !== "undefined") {
          request.recaptchaConfig = auth_config_1.RecaptchaAuthConfig.buildServerRequest(tenantOptions.recaptchaConfig);
        }
        if (typeof tenantOptions.passwordPolicyConfig !== "undefined") {
          request.passwordPolicyConfig = auth_config_1.PasswordPolicyAuthConfig.buildServerRequest(tenantOptions.passwordPolicyConfig);
        }
        if (typeof tenantOptions.emailPrivacyConfig !== "undefined") {
          request.emailPrivacyConfig = tenantOptions.emailPrivacyConfig;
        }
        return request;
      }
      /**
       * Returns the tenant ID corresponding to the resource name if available.
       *
       * @param resourceName - The server side resource name
       * @returns The tenant ID corresponding to the resource, null otherwise.
       *
       * @internal
       */
      static getTenantIdFromResourceName(resourceName) {
        const matchTenantRes = resourceName.match(/\/tenants\/(.*)$/);
        if (!matchTenantRes || matchTenantRes.length < 2) {
          return null;
        }
        return matchTenantRes[1];
      }
      /**
       * Validates a tenant options object. Throws an error on failure.
       *
       * @param request - The tenant options object to validate.
       * @param createRequest - Whether this is a create request.
       */
      static validate(request, createRequest) {
        const validKeys = {
          displayName: true,
          emailSignInConfig: true,
          anonymousSignInEnabled: true,
          multiFactorConfig: true,
          testPhoneNumbers: true,
          smsRegionConfig: true,
          recaptchaConfig: true,
          passwordPolicyConfig: true,
          emailPrivacyConfig: true
        };
        const label = createRequest ? "CreateTenantRequest" : "UpdateTenantRequest";
        if (!validator.isNonNullObject(request)) {
          throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_ARGUMENT, `"${label}" must be a valid non-null object.`);
        }
        for (const key in request) {
          if (!(key in validKeys)) {
            throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_ARGUMENT, `"${key}" is not a valid ${label} parameter.`);
          }
        }
        if (typeof request.displayName !== "undefined" && !validator.isNonEmptyString(request.displayName)) {
          throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_ARGUMENT, `"${label}.displayName" must be a valid non-empty string.`);
        }
        if (typeof request.emailSignInConfig !== "undefined") {
          auth_config_1.EmailSignInConfig.buildServerRequest(request.emailSignInConfig);
        }
        if (typeof request.testPhoneNumbers !== "undefined" && request.testPhoneNumbers !== null) {
          (0, auth_config_1.validateTestPhoneNumbers)(request.testPhoneNumbers);
        } else if (request.testPhoneNumbers === null && createRequest) {
          throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_ARGUMENT, `"${label}.testPhoneNumbers" must be a non-null object.`);
        }
        if (typeof request.multiFactorConfig !== "undefined") {
          auth_config_1.MultiFactorAuthConfig.buildServerRequest(request.multiFactorConfig);
        }
        if (typeof request.smsRegionConfig !== "undefined") {
          auth_config_1.SmsRegionsAuthConfig.validate(request.smsRegionConfig);
        }
        if (typeof request.recaptchaConfig !== "undefined") {
          auth_config_1.RecaptchaAuthConfig.buildServerRequest(request.recaptchaConfig);
        }
        if (typeof request.passwordPolicyConfig !== "undefined") {
          auth_config_1.PasswordPolicyAuthConfig.buildServerRequest(request.passwordPolicyConfig);
        }
        if (typeof request.emailPrivacyConfig !== "undefined") {
          auth_config_1.EmailPrivacyAuthConfig.validate(request.emailPrivacyConfig);
        }
      }
      /**
       * The Tenant object constructor.
       *
       * @param response - The server side response used to initialize the Tenant object.
       * @constructor
       * @internal
       */
      constructor(response) {
        const tenantId = _Tenant.getTenantIdFromResourceName(response.name);
        if (!tenantId) {
          throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INTERNAL_ERROR, "INTERNAL ASSERT FAILED: Invalid tenant response");
        }
        this.tenantId = tenantId;
        this.displayName = response.displayName;
        try {
          this.emailSignInConfig_ = new auth_config_1.EmailSignInConfig(response);
        } catch (e) {
          this.emailSignInConfig_ = new auth_config_1.EmailSignInConfig({
            allowPasswordSignup: false
          });
        }
        this.anonymousSignInEnabled = !!response.enableAnonymousUser;
        if (typeof response.mfaConfig !== "undefined") {
          this.multiFactorConfig_ = new auth_config_1.MultiFactorAuthConfig(response.mfaConfig);
        }
        if (typeof response.testPhoneNumbers !== "undefined") {
          this.testPhoneNumbers = (0, deep_copy_1.deepCopy)(response.testPhoneNumbers || {});
        }
        if (typeof response.smsRegionConfig !== "undefined") {
          this.smsRegionConfig = (0, deep_copy_1.deepCopy)(response.smsRegionConfig);
        }
        if (typeof response.recaptchaConfig !== "undefined") {
          this.recaptchaConfig_ = new auth_config_1.RecaptchaAuthConfig(response.recaptchaConfig);
        }
        if (typeof response.passwordPolicyConfig !== "undefined") {
          this.passwordPolicyConfig = new auth_config_1.PasswordPolicyAuthConfig(response.passwordPolicyConfig);
        }
        if (typeof response.emailPrivacyConfig !== "undefined") {
          this.emailPrivacyConfig = (0, deep_copy_1.deepCopy)(response.emailPrivacyConfig);
        }
      }
      /**
       * The email sign in provider configuration.
       */
      get emailSignInConfig() {
        return this.emailSignInConfig_;
      }
      /**
       * The multi-factor auth configuration on the current tenant.
       */
      get multiFactorConfig() {
        return this.multiFactorConfig_;
      }
      /**
       * The recaptcha config auth configuration of the current tenant.
       */
      get recaptchaConfig() {
        return this.recaptchaConfig_;
      }
      /**
       * Returns a JSON-serializable representation of this object.
       *
       * @returns A JSON-serializable representation of this object.
       */
      toJSON() {
        const json2 = {
          tenantId: this.tenantId,
          displayName: this.displayName,
          emailSignInConfig: this.emailSignInConfig_?.toJSON(),
          multiFactorConfig: this.multiFactorConfig_?.toJSON(),
          anonymousSignInEnabled: this.anonymousSignInEnabled,
          testPhoneNumbers: this.testPhoneNumbers,
          smsRegionConfig: (0, deep_copy_1.deepCopy)(this.smsRegionConfig),
          recaptchaConfig: (0, deep_copy_1.deepCopy)(this.recaptchaConfig),
          passwordPolicyConfig: (0, deep_copy_1.deepCopy)(this.passwordPolicyConfig),
          emailPrivacyConfig: (0, deep_copy_1.deepCopy)(this.emailPrivacyConfig)
        };
        if (typeof json2.multiFactorConfig === "undefined") {
          delete json2.multiFactorConfig;
        }
        if (typeof json2.testPhoneNumbers === "undefined") {
          delete json2.testPhoneNumbers;
        }
        if (typeof json2.smsRegionConfig === "undefined") {
          delete json2.smsRegionConfig;
        }
        if (typeof json2.recaptchaConfig === "undefined") {
          delete json2.recaptchaConfig;
        }
        if (typeof json2.passwordPolicyConfig === "undefined") {
          delete json2.passwordPolicyConfig;
        }
        if (typeof json2.emailPrivacyConfig === "undefined") {
          delete json2.emailPrivacyConfig;
        }
        return json2;
      }
    };
    exports.Tenant = Tenant;
  }
});

// ../../app/node_modules/firebase-admin/lib/auth/identifier.js
var require_identifier = __commonJS({
  "../../app/node_modules/firebase-admin/lib/auth/identifier.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.isProviderIdentifier = exports.isPhoneIdentifier = exports.isEmailIdentifier = exports.isUidIdentifier = void 0;
    function isUidIdentifier(id) {
      return id.uid !== void 0;
    }
    exports.isUidIdentifier = isUidIdentifier;
    function isEmailIdentifier(id) {
      return id.email !== void 0;
    }
    exports.isEmailIdentifier = isEmailIdentifier;
    function isPhoneIdentifier(id) {
      return id.phoneNumber !== void 0;
    }
    exports.isPhoneIdentifier = isPhoneIdentifier;
    function isProviderIdentifier(id) {
      const pid = id;
      return pid.providerId !== void 0 && pid.providerUid !== void 0;
    }
    exports.isProviderIdentifier = isProviderIdentifier;
  }
});

// ../../app/node_modules/firebase-admin/lib/auth/project-config.js
var require_project_config = __commonJS({
  "../../app/node_modules/firebase-admin/lib/auth/project-config.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.ProjectConfig = void 0;
    var validator = require_validator();
    var error_1 = require_error();
    var auth_config_1 = require_auth_config();
    var deep_copy_1 = require_deep_copy();
    var ProjectConfig = class _ProjectConfig {
      /**
       * The multi-factor auth configuration.
       */
      get multiFactorConfig() {
        return this.multiFactorConfig_;
      }
      /**
       * The reCAPTCHA configuration.
       */
      get recaptchaConfig() {
        return this.recaptchaConfig_;
      }
      /**
       * Validates a project config options object. Throws an error on failure.
       *
       * @param request - The project config options object to validate.
       */
      static validate(request) {
        if (!validator.isNonNullObject(request)) {
          throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_ARGUMENT, '"UpdateProjectConfigRequest" must be a valid non-null object.');
        }
        const validKeys = {
          smsRegionConfig: true,
          multiFactorConfig: true,
          recaptchaConfig: true,
          passwordPolicyConfig: true,
          emailPrivacyConfig: true
        };
        for (const key in request) {
          if (!(key in validKeys)) {
            throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_ARGUMENT, `"${key}" is not a valid UpdateProjectConfigRequest parameter.`);
          }
        }
        if (typeof request.smsRegionConfig !== "undefined") {
          auth_config_1.SmsRegionsAuthConfig.validate(request.smsRegionConfig);
        }
        if (typeof request.multiFactorConfig !== "undefined") {
          auth_config_1.MultiFactorAuthConfig.validate(request.multiFactorConfig);
        }
        if (typeof request.recaptchaConfig !== "undefined") {
          auth_config_1.RecaptchaAuthConfig.validate(request.recaptchaConfig);
        }
        if (typeof request.passwordPolicyConfig !== "undefined") {
          auth_config_1.PasswordPolicyAuthConfig.validate(request.passwordPolicyConfig);
        }
        if (typeof request.emailPrivacyConfig !== "undefined") {
          auth_config_1.EmailPrivacyAuthConfig.validate(request.emailPrivacyConfig);
        }
      }
      /**
       * Build the corresponding server request for a UpdateProjectConfigRequest object.
       * @param configOptions - The properties to convert to a server request.
       * @returns  The equivalent server request.
       *
       * @internal
       */
      static buildServerRequest(configOptions) {
        _ProjectConfig.validate(configOptions);
        const request = {};
        if (typeof configOptions.smsRegionConfig !== "undefined") {
          request.smsRegionConfig = configOptions.smsRegionConfig;
        }
        if (typeof configOptions.multiFactorConfig !== "undefined") {
          request.mfa = auth_config_1.MultiFactorAuthConfig.buildServerRequest(configOptions.multiFactorConfig);
        }
        if (typeof configOptions.recaptchaConfig !== "undefined") {
          request.recaptchaConfig = auth_config_1.RecaptchaAuthConfig.buildServerRequest(configOptions.recaptchaConfig);
        }
        if (typeof configOptions.passwordPolicyConfig !== "undefined") {
          request.passwordPolicyConfig = auth_config_1.PasswordPolicyAuthConfig.buildServerRequest(configOptions.passwordPolicyConfig);
        }
        if (typeof configOptions.emailPrivacyConfig !== "undefined") {
          request.emailPrivacyConfig = configOptions.emailPrivacyConfig;
        }
        return request;
      }
      /**
       * The Project Config object constructor.
       *
       * @param response - The server side response used to initialize the Project Config object.
       * @constructor
       * @internal
       */
      constructor(response) {
        if (typeof response.smsRegionConfig !== "undefined") {
          this.smsRegionConfig = response.smsRegionConfig;
        }
        if (typeof response.mfa !== "undefined") {
          this.multiFactorConfig_ = new auth_config_1.MultiFactorAuthConfig(response.mfa);
        }
        if (typeof response.recaptchaConfig !== "undefined") {
          this.recaptchaConfig_ = new auth_config_1.RecaptchaAuthConfig(response.recaptchaConfig);
        }
        if (typeof response.passwordPolicyConfig !== "undefined") {
          this.passwordPolicyConfig = new auth_config_1.PasswordPolicyAuthConfig(response.passwordPolicyConfig);
        }
        if (typeof response.emailPrivacyConfig !== "undefined") {
          this.emailPrivacyConfig = response.emailPrivacyConfig;
        }
      }
      /**
       * Returns a JSON-serializable representation of this object.
       *
       * @returns A JSON-serializable representation of this object.
       */
      toJSON() {
        const json2 = {
          smsRegionConfig: (0, deep_copy_1.deepCopy)(this.smsRegionConfig),
          multiFactorConfig: (0, deep_copy_1.deepCopy)(this.multiFactorConfig),
          recaptchaConfig: (0, deep_copy_1.deepCopy)(this.recaptchaConfig),
          passwordPolicyConfig: (0, deep_copy_1.deepCopy)(this.passwordPolicyConfig),
          emailPrivacyConfig: (0, deep_copy_1.deepCopy)(this.emailPrivacyConfig)
        };
        if (typeof json2.smsRegionConfig === "undefined") {
          delete json2.smsRegionConfig;
        }
        if (typeof json2.multiFactorConfig === "undefined") {
          delete json2.multiFactorConfig;
        }
        if (typeof json2.recaptchaConfig === "undefined") {
          delete json2.recaptchaConfig;
        }
        if (typeof json2.passwordPolicyConfig === "undefined") {
          delete json2.passwordPolicyConfig;
        }
        if (typeof json2.emailPrivacyConfig === "undefined") {
          delete json2.emailPrivacyConfig;
        }
        return json2;
      }
    };
    exports.ProjectConfig = ProjectConfig;
  }
});

// ../../app/node_modules/firebase-admin/lib/auth/auth-api-request.js
var require_auth_api_request = __commonJS({
  "../../app/node_modules/firebase-admin/lib/auth/auth-api-request.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.useEmulator = exports.TenantAwareAuthRequestHandler = exports.AuthRequestHandler = exports.AbstractAuthRequestHandler = exports.FIREBASE_AUTH_SIGN_UP_NEW_USER = exports.FIREBASE_AUTH_SET_ACCOUNT_INFO = exports.FIREBASE_AUTH_BATCH_DELETE_ACCOUNTS = exports.FIREBASE_AUTH_DELETE_ACCOUNT = exports.FIREBASE_AUTH_GET_ACCOUNTS_INFO = exports.FIREBASE_AUTH_GET_ACCOUNT_INFO = exports.FIREBASE_AUTH_DOWNLOAD_ACCOUNT = exports.FIREBASE_AUTH_UPLOAD_ACCOUNT = exports.FIREBASE_AUTH_CREATE_SESSION_COOKIE = exports.EMAIL_ACTION_REQUEST_TYPES = exports.RESERVED_CLAIMS = void 0;
    var validator = require_validator();
    var deep_copy_1 = require_deep_copy();
    var error_1 = require_error();
    var api_request_1 = require_api_request();
    var utils = require_utils();
    var user_import_builder_1 = require_user_import_builder();
    var action_code_settings_builder_1 = require_action_code_settings_builder();
    var tenant_1 = require_tenant();
    var identifier_1 = require_identifier();
    var auth_config_1 = require_auth_config();
    var project_config_1 = require_project_config();
    var FIREBASE_AUTH_HEADERS = {
      "X-Client-Version": `Node/Admin/${utils.getSdkVersion()}`,
      "X-Goog-Api-Client": `gl-node/${process.versions.node} fire-admin/${utils.getSdkVersion()}`
    };
    var FIREBASE_AUTH_TIMEOUT = 25e3;
    exports.RESERVED_CLAIMS = [
      "acr",
      "amr",
      "at_hash",
      "aud",
      "auth_time",
      "azp",
      "cnf",
      "c_hash",
      "exp",
      "iat",
      "iss",
      "jti",
      "nbf",
      "nonce",
      "sub",
      "firebase"
    ];
    exports.EMAIL_ACTION_REQUEST_TYPES = [
      "PASSWORD_RESET",
      "VERIFY_EMAIL",
      "EMAIL_SIGNIN",
      "VERIFY_AND_CHANGE_EMAIL"
    ];
    var MAX_CLAIMS_PAYLOAD_SIZE = 1e3;
    var MAX_DOWNLOAD_ACCOUNT_PAGE_SIZE = 1e3;
    var MAX_UPLOAD_ACCOUNT_BATCH_SIZE = 1e3;
    var MAX_GET_ACCOUNTS_BATCH_SIZE = 100;
    var MAX_DELETE_ACCOUNTS_BATCH_SIZE = 1e3;
    var MIN_SESSION_COOKIE_DURATION_SECS = 5 * 60;
    var MAX_SESSION_COOKIE_DURATION_SECS = 14 * 24 * 60 * 60;
    var MAX_LIST_PROVIDER_CONFIGURATION_PAGE_SIZE = 100;
    var FIREBASE_AUTH_BASE_URL_FORMAT = "https://identitytoolkit.googleapis.com/{version}/projects/{projectId}{api}";
    var FIREBASE_AUTH_EMULATOR_BASE_URL_FORMAT = "http://{host}/identitytoolkit.googleapis.com/{version}/projects/{projectId}{api}";
    var FIREBASE_AUTH_TENANT_URL_FORMAT = FIREBASE_AUTH_BASE_URL_FORMAT.replace("projects/{projectId}", "projects/{projectId}/tenants/{tenantId}");
    var FIREBASE_AUTH_EMULATOR_TENANT_URL_FORMAT = FIREBASE_AUTH_EMULATOR_BASE_URL_FORMAT.replace("projects/{projectId}", "projects/{projectId}/tenants/{tenantId}");
    var MAX_LIST_TENANT_PAGE_SIZE = 1e3;
    var WriteOperationType;
    (function(WriteOperationType2) {
      WriteOperationType2["Create"] = "create";
      WriteOperationType2["Update"] = "update";
      WriteOperationType2["Upload"] = "upload";
    })(WriteOperationType || (WriteOperationType = {}));
    var AuthResourceUrlBuilder = class {
      /**
       * The resource URL builder constructor.
       *
       * @param projectId - The resource project ID.
       * @param version - The endpoint API version.
       * @constructor
       */
      constructor(app, version = "v1") {
        this.app = app;
        this.version = version;
        if (useEmulator()) {
          this.urlFormat = utils.formatString(FIREBASE_AUTH_EMULATOR_BASE_URL_FORMAT, {
            host: emulatorHost()
          });
        } else {
          this.urlFormat = FIREBASE_AUTH_BASE_URL_FORMAT;
        }
      }
      /**
       * Returns the resource URL corresponding to the provided parameters.
       *
       * @param api - The backend API name.
       * @param params - The optional additional parameters to substitute in the
       *     URL path.
       * @returns The corresponding resource URL.
       */
      getUrl(api, params) {
        return this.getProjectId().then((projectId) => {
          const baseParams = {
            version: this.version,
            projectId,
            api: api || ""
          };
          const baseUrl = utils.formatString(this.urlFormat, baseParams);
          return utils.formatString(baseUrl, params || {});
        });
      }
      getProjectId() {
        if (this.projectId) {
          return Promise.resolve(this.projectId);
        }
        return utils.findProjectId(this.app).then((projectId) => {
          if (!validator.isNonEmptyString(projectId)) {
            throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_CREDENTIAL, "Failed to determine project ID for Auth. Initialize the SDK with service account credentials or set project ID as an app option. Alternatively set the GOOGLE_CLOUD_PROJECT environment variable.");
          }
          this.projectId = projectId;
          return projectId;
        });
      }
    };
    var TenantAwareAuthResourceUrlBuilder = class extends AuthResourceUrlBuilder {
      /**
       * The tenant aware resource URL builder constructor.
       *
       * @param projectId - The resource project ID.
       * @param version - The endpoint API version.
       * @param tenantId - The tenant ID.
       * @constructor
       */
      constructor(app, version, tenantId) {
        super(app, version);
        this.app = app;
        this.version = version;
        this.tenantId = tenantId;
        if (useEmulator()) {
          this.urlFormat = utils.formatString(FIREBASE_AUTH_EMULATOR_TENANT_URL_FORMAT, {
            host: emulatorHost()
          });
        } else {
          this.urlFormat = FIREBASE_AUTH_TENANT_URL_FORMAT;
        }
      }
      /**
       * Returns the resource URL corresponding to the provided parameters.
       *
       * @param api - The backend API name.
       * @param params - The optional additional parameters to substitute in the
       *     URL path.
       * @returns The corresponding resource URL.
       */
      getUrl(api, params) {
        return super.getUrl(api, params).then((url) => {
          return utils.formatString(url, { tenantId: this.tenantId });
        });
      }
    };
    var AuthHttpClient = class extends api_request_1.AuthorizedHttpClient {
      getToken() {
        if (useEmulator()) {
          return Promise.resolve("owner");
        }
        return super.getToken();
      }
    };
    function validateAuthFactorInfo(request) {
      const validKeys = {
        mfaEnrollmentId: true,
        displayName: true,
        phoneInfo: true,
        enrolledAt: true
      };
      for (const key in request) {
        if (!(key in validKeys)) {
          delete request[key];
        }
      }
      const authFactorInfoIdentifier = request.mfaEnrollmentId || request.phoneInfo || JSON.stringify(request);
      if (typeof request.mfaEnrollmentId !== "undefined" && !validator.isNonEmptyString(request.mfaEnrollmentId)) {
        throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_UID, 'The second factor "uid" must be a valid non-empty string.');
      }
      if (typeof request.displayName !== "undefined" && !validator.isString(request.displayName)) {
        throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_DISPLAY_NAME, `The second factor "displayName" for "${authFactorInfoIdentifier}" must be a valid string.`);
      }
      if (typeof request.enrolledAt !== "undefined" && !validator.isISODateString(request.enrolledAt)) {
        throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_ENROLLMENT_TIME, `The second factor "enrollmentTime" for "${authFactorInfoIdentifier}" must be a valid UTC date string.`);
      }
      if (typeof request.phoneInfo !== "undefined") {
        if (!validator.isPhoneNumber(request.phoneInfo)) {
          throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_PHONE_NUMBER, `The second factor "phoneNumber" for "${authFactorInfoIdentifier}" must be a non-empty E.164 standard compliant identifier string.`);
        }
      } else {
        throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_ENROLLED_FACTORS, "MFAInfo object provided is invalid.");
      }
    }
    function validateProviderUserInfo(request) {
      const validKeys = {
        rawId: true,
        providerId: true,
        email: true,
        displayName: true,
        photoUrl: true
      };
      for (const key in request) {
        if (!(key in validKeys)) {
          delete request[key];
        }
      }
      if (!validator.isNonEmptyString(request.providerId)) {
        throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_PROVIDER_ID);
      }
      if (typeof request.displayName !== "undefined" && typeof request.displayName !== "string") {
        throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_DISPLAY_NAME, `The provider "displayName" for "${request.providerId}" must be a valid string.`);
      }
      if (!validator.isNonEmptyString(request.rawId)) {
        throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_UID, `The provider "uid" for "${request.providerId}" must be a valid non-empty string.`);
      }
      if (typeof request.email !== "undefined" && !validator.isEmail(request.email)) {
        throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_EMAIL, `The provider "email" for "${request.providerId}" must be a valid email string.`);
      }
      if (typeof request.photoUrl !== "undefined" && !validator.isURL(request.photoUrl)) {
        throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_PHOTO_URL, `The provider "photoURL" for "${request.providerId}" must be a valid URL string.`);
      }
    }
    function validateCreateEditRequest(request, writeOperationType) {
      const uploadAccountRequest = writeOperationType === WriteOperationType.Upload;
      const validKeys = {
        displayName: true,
        localId: true,
        email: true,
        password: true,
        rawPassword: true,
        emailVerified: true,
        photoUrl: true,
        disabled: true,
        disableUser: true,
        deleteAttribute: true,
        deleteProvider: true,
        sanityCheck: true,
        phoneNumber: true,
        customAttributes: true,
        validSince: true,
        // Pass linkProviderUserInfo only for updates (i.e. not for uploads.)
        linkProviderUserInfo: !uploadAccountRequest,
        // Pass tenantId only for uploadAccount requests.
        tenantId: uploadAccountRequest,
        passwordHash: uploadAccountRequest,
        salt: uploadAccountRequest,
        createdAt: uploadAccountRequest,
        lastLoginAt: uploadAccountRequest,
        providerUserInfo: uploadAccountRequest,
        mfaInfo: uploadAccountRequest,
        // Only for non-uploadAccount requests.
        mfa: !uploadAccountRequest
      };
      for (const key in request) {
        if (!(key in validKeys)) {
          delete request[key];
        }
      }
      if (typeof request.tenantId !== "undefined" && !validator.isNonEmptyString(request.tenantId)) {
        throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_TENANT_ID);
      }
      if (typeof request.displayName !== "undefined" && !validator.isString(request.displayName)) {
        throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_DISPLAY_NAME);
      }
      if ((typeof request.localId !== "undefined" || uploadAccountRequest) && !validator.isUid(request.localId)) {
        throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_UID);
      }
      if (typeof request.email !== "undefined" && !validator.isEmail(request.email)) {
        throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_EMAIL);
      }
      if (typeof request.phoneNumber !== "undefined" && !validator.isPhoneNumber(request.phoneNumber)) {
        throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_PHONE_NUMBER);
      }
      if (typeof request.password !== "undefined" && !validator.isPassword(request.password)) {
        throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_PASSWORD);
      }
      if (typeof request.rawPassword !== "undefined" && !validator.isPassword(request.rawPassword)) {
        throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_PASSWORD);
      }
      if (typeof request.emailVerified !== "undefined" && typeof request.emailVerified !== "boolean") {
        throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_EMAIL_VERIFIED);
      }
      if (typeof request.photoUrl !== "undefined" && !validator.isURL(request.photoUrl)) {
        throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_PHOTO_URL);
      }
      if (typeof request.disabled !== "undefined" && typeof request.disabled !== "boolean") {
        throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_DISABLED_FIELD);
      }
      if (typeof request.validSince !== "undefined" && !validator.isNumber(request.validSince)) {
        throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_TOKENS_VALID_AFTER_TIME);
      }
      if (typeof request.createdAt !== "undefined" && !validator.isNumber(request.createdAt)) {
        throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_CREATION_TIME);
      }
      if (typeof request.lastLoginAt !== "undefined" && !validator.isNumber(request.lastLoginAt)) {
        throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_LAST_SIGN_IN_TIME);
      }
      if (typeof request.disableUser !== "undefined" && typeof request.disableUser !== "boolean") {
        throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_DISABLED_FIELD);
      }
      if (typeof request.customAttributes !== "undefined") {
        let developerClaims;
        try {
          developerClaims = JSON.parse(request.customAttributes);
        } catch (error) {
          throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_CLAIMS, error.message);
        }
        const invalidClaims = [];
        exports.RESERVED_CLAIMS.forEach((blacklistedClaim) => {
          if (Object.prototype.hasOwnProperty.call(developerClaims, blacklistedClaim)) {
            invalidClaims.push(blacklistedClaim);
          }
        });
        if (invalidClaims.length > 0) {
          throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.FORBIDDEN_CLAIM, invalidClaims.length > 1 ? `Developer claims "${invalidClaims.join('", "')}" are reserved and cannot be specified.` : `Developer claim "${invalidClaims[0]}" is reserved and cannot be specified.`);
        }
        if (request.customAttributes.length > MAX_CLAIMS_PAYLOAD_SIZE) {
          throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.CLAIMS_TOO_LARGE, `Developer claims payload should not exceed ${MAX_CLAIMS_PAYLOAD_SIZE} characters.`);
        }
      }
      if (typeof request.passwordHash !== "undefined" && !validator.isString(request.passwordHash)) {
        throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_PASSWORD_HASH);
      }
      if (typeof request.salt !== "undefined" && !validator.isString(request.salt)) {
        throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_PASSWORD_SALT);
      }
      if (typeof request.providerUserInfo !== "undefined" && !validator.isArray(request.providerUserInfo)) {
        throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_PROVIDER_DATA);
      } else if (validator.isArray(request.providerUserInfo)) {
        request.providerUserInfo.forEach((providerUserInfoEntry) => {
          validateProviderUserInfo(providerUserInfoEntry);
        });
      }
      if (typeof request.linkProviderUserInfo !== "undefined") {
        validateProviderUserInfo(request.linkProviderUserInfo);
      }
      let enrollments = null;
      if (request.mfaInfo) {
        enrollments = request.mfaInfo;
      } else if (request.mfa && request.mfa.enrollments) {
        enrollments = request.mfa.enrollments;
      }
      if (enrollments) {
        if (!validator.isArray(enrollments)) {
          throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_ENROLLED_FACTORS);
        }
        enrollments.forEach((authFactorInfoEntry) => {
          validateAuthFactorInfo(authFactorInfoEntry);
        });
      }
    }
    exports.FIREBASE_AUTH_CREATE_SESSION_COOKIE = new api_request_1.ApiSettings(":createSessionCookie", "POST").setRequestValidator((request) => {
      if (!validator.isNonEmptyString(request.idToken)) {
        throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_ID_TOKEN);
      }
      if (!validator.isNumber(request.validDuration) || request.validDuration < MIN_SESSION_COOKIE_DURATION_SECS || request.validDuration > MAX_SESSION_COOKIE_DURATION_SECS) {
        throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_SESSION_COOKIE_DURATION);
      }
    }).setResponseValidator((response) => {
      if (!validator.isNonEmptyString(response.sessionCookie)) {
        throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INTERNAL_ERROR);
      }
    });
    exports.FIREBASE_AUTH_UPLOAD_ACCOUNT = new api_request_1.ApiSettings("/accounts:batchCreate", "POST");
    exports.FIREBASE_AUTH_DOWNLOAD_ACCOUNT = new api_request_1.ApiSettings("/accounts:batchGet", "GET").setRequestValidator((request) => {
      if (typeof request.nextPageToken !== "undefined" && !validator.isNonEmptyString(request.nextPageToken)) {
        throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_PAGE_TOKEN);
      }
      if (!validator.isNumber(request.maxResults) || request.maxResults <= 0 || request.maxResults > MAX_DOWNLOAD_ACCOUNT_PAGE_SIZE) {
        throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_ARGUMENT, `Required "maxResults" must be a positive integer that does not exceed ${MAX_DOWNLOAD_ACCOUNT_PAGE_SIZE}.`);
      }
    });
    exports.FIREBASE_AUTH_GET_ACCOUNT_INFO = new api_request_1.ApiSettings("/accounts:lookup", "POST").setRequestValidator((request) => {
      if (!request.localId && !request.email && !request.phoneNumber && !request.federatedUserId) {
        throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INTERNAL_ERROR, "INTERNAL ASSERT FAILED: Server request is missing user identifier");
      }
    }).setResponseValidator((response) => {
      if (!response.users || !response.users.length) {
        throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.USER_NOT_FOUND);
      }
    });
    exports.FIREBASE_AUTH_GET_ACCOUNTS_INFO = new api_request_1.ApiSettings("/accounts:lookup", "POST").setRequestValidator((request) => {
      if (!request.localId && !request.email && !request.phoneNumber && !request.federatedUserId) {
        throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INTERNAL_ERROR, "INTERNAL ASSERT FAILED: Server request is missing user identifier");
      }
    });
    exports.FIREBASE_AUTH_DELETE_ACCOUNT = new api_request_1.ApiSettings("/accounts:delete", "POST").setRequestValidator((request) => {
      if (!request.localId) {
        throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INTERNAL_ERROR, "INTERNAL ASSERT FAILED: Server request is missing user identifier");
      }
    });
    exports.FIREBASE_AUTH_BATCH_DELETE_ACCOUNTS = new api_request_1.ApiSettings("/accounts:batchDelete", "POST").setRequestValidator((request) => {
      if (!request.localIds) {
        throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INTERNAL_ERROR, "INTERNAL ASSERT FAILED: Server request is missing user identifiers");
      }
      if (typeof request.force === "undefined" || request.force !== true) {
        throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INTERNAL_ERROR, "INTERNAL ASSERT FAILED: Server request is missing force=true field");
      }
    }).setResponseValidator((response) => {
      const errors = response.errors || [];
      errors.forEach((batchDeleteErrorInfo) => {
        if (typeof batchDeleteErrorInfo.index === "undefined") {
          throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INTERNAL_ERROR, "INTERNAL ASSERT FAILED: Server BatchDeleteAccountResponse is missing an errors.index field");
        }
        if (!batchDeleteErrorInfo.localId) {
          throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INTERNAL_ERROR, "INTERNAL ASSERT FAILED: Server BatchDeleteAccountResponse is missing an errors.localId field");
        }
      });
    });
    exports.FIREBASE_AUTH_SET_ACCOUNT_INFO = new api_request_1.ApiSettings("/accounts:update", "POST").setRequestValidator((request) => {
      if (typeof request.localId === "undefined") {
        throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INTERNAL_ERROR, "INTERNAL ASSERT FAILED: Server request is missing user identifier");
      }
      if (typeof request.tenantId !== "undefined") {
        throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_ARGUMENT, '"tenantId" is an invalid "UpdateRequest" property.');
      }
      validateCreateEditRequest(request, WriteOperationType.Update);
    }).setResponseValidator((response) => {
      if (!response.localId) {
        throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.USER_NOT_FOUND);
      }
    });
    exports.FIREBASE_AUTH_SIGN_UP_NEW_USER = new api_request_1.ApiSettings("/accounts", "POST").setRequestValidator((request) => {
      if (typeof request.customAttributes !== "undefined") {
        throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_ARGUMENT, '"customAttributes" cannot be set when creating a new user.');
      }
      if (typeof request.validSince !== "undefined") {
        throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_ARGUMENT, '"validSince" cannot be set when creating a new user.');
      }
      if (typeof request.tenantId !== "undefined") {
        throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_ARGUMENT, '"tenantId" is an invalid "CreateRequest" property.');
      }
      validateCreateEditRequest(request, WriteOperationType.Create);
    }).setResponseValidator((response) => {
      if (!response.localId) {
        throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INTERNAL_ERROR, "INTERNAL ASSERT FAILED: Unable to create new user");
      }
    });
    var FIREBASE_AUTH_GET_OOB_CODE = new api_request_1.ApiSettings("/accounts:sendOobCode", "POST").setRequestValidator((request) => {
      if (!validator.isEmail(request.email)) {
        throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_EMAIL);
      }
      if (typeof request.newEmail !== "undefined" && !validator.isEmail(request.newEmail)) {
        throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_NEW_EMAIL);
      }
      if (exports.EMAIL_ACTION_REQUEST_TYPES.indexOf(request.requestType) === -1) {
        throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_ARGUMENT, `"${request.requestType}" is not a supported email action request type.`);
      }
    }).setResponseValidator((response) => {
      if (!response.oobLink) {
        throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INTERNAL_ERROR, "INTERNAL ASSERT FAILED: Unable to create the email action link");
      }
    });
    var GET_OAUTH_IDP_CONFIG = new api_request_1.ApiSettings("/oauthIdpConfigs/{providerId}", "GET").setResponseValidator((response) => {
      if (!validator.isNonEmptyString(response.name)) {
        throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INTERNAL_ERROR, "INTERNAL ASSERT FAILED: Unable to get OIDC configuration");
      }
    });
    var DELETE_OAUTH_IDP_CONFIG = new api_request_1.ApiSettings("/oauthIdpConfigs/{providerId}", "DELETE");
    var CREATE_OAUTH_IDP_CONFIG = new api_request_1.ApiSettings("/oauthIdpConfigs?oauthIdpConfigId={providerId}", "POST").setResponseValidator((response) => {
      if (!validator.isNonEmptyString(response.name)) {
        throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INTERNAL_ERROR, "INTERNAL ASSERT FAILED: Unable to create new OIDC configuration");
      }
    });
    var UPDATE_OAUTH_IDP_CONFIG = new api_request_1.ApiSettings("/oauthIdpConfigs/{providerId}?updateMask={updateMask}", "PATCH").setResponseValidator((response) => {
      if (!validator.isNonEmptyString(response.name)) {
        throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INTERNAL_ERROR, "INTERNAL ASSERT FAILED: Unable to update OIDC configuration");
      }
    });
    var LIST_OAUTH_IDP_CONFIGS = new api_request_1.ApiSettings("/oauthIdpConfigs", "GET").setRequestValidator((request) => {
      if (typeof request.pageToken !== "undefined" && !validator.isNonEmptyString(request.pageToken)) {
        throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_PAGE_TOKEN);
      }
      if (!validator.isNumber(request.pageSize) || request.pageSize <= 0 || request.pageSize > MAX_LIST_PROVIDER_CONFIGURATION_PAGE_SIZE) {
        throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_ARGUMENT, `Required "maxResults" must be a positive integer that does not exceed ${MAX_LIST_PROVIDER_CONFIGURATION_PAGE_SIZE}.`);
      }
    });
    var GET_INBOUND_SAML_CONFIG = new api_request_1.ApiSettings("/inboundSamlConfigs/{providerId}", "GET").setResponseValidator((response) => {
      if (!validator.isNonEmptyString(response.name)) {
        throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INTERNAL_ERROR, "INTERNAL ASSERT FAILED: Unable to get SAML configuration");
      }
    });
    var DELETE_INBOUND_SAML_CONFIG = new api_request_1.ApiSettings("/inboundSamlConfigs/{providerId}", "DELETE");
    var CREATE_INBOUND_SAML_CONFIG = new api_request_1.ApiSettings("/inboundSamlConfigs?inboundSamlConfigId={providerId}", "POST").setResponseValidator((response) => {
      if (!validator.isNonEmptyString(response.name)) {
        throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INTERNAL_ERROR, "INTERNAL ASSERT FAILED: Unable to create new SAML configuration");
      }
    });
    var UPDATE_INBOUND_SAML_CONFIG = new api_request_1.ApiSettings("/inboundSamlConfigs/{providerId}?updateMask={updateMask}", "PATCH").setResponseValidator((response) => {
      if (!validator.isNonEmptyString(response.name)) {
        throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INTERNAL_ERROR, "INTERNAL ASSERT FAILED: Unable to update SAML configuration");
      }
    });
    var LIST_INBOUND_SAML_CONFIGS = new api_request_1.ApiSettings("/inboundSamlConfigs", "GET").setRequestValidator((request) => {
      if (typeof request.pageToken !== "undefined" && !validator.isNonEmptyString(request.pageToken)) {
        throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_PAGE_TOKEN);
      }
      if (!validator.isNumber(request.pageSize) || request.pageSize <= 0 || request.pageSize > MAX_LIST_PROVIDER_CONFIGURATION_PAGE_SIZE) {
        throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_ARGUMENT, `Required "maxResults" must be a positive integer that does not exceed ${MAX_LIST_PROVIDER_CONFIGURATION_PAGE_SIZE}.`);
      }
    });
    var AbstractAuthRequestHandler = class _AbstractAuthRequestHandler {
      /**
       * @param response - The response to check for errors.
       * @returns The error code if present; null otherwise.
       */
      static getErrorCode(response) {
        return validator.isNonNullObject(response) && response.error && response.error.message || null;
      }
      static addUidToRequest(id, request) {
        if (!validator.isUid(id.uid)) {
          throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_UID);
        }
        request.localId ? request.localId.push(id.uid) : request.localId = [id.uid];
        return request;
      }
      static addEmailToRequest(id, request) {
        if (!validator.isEmail(id.email)) {
          throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_EMAIL);
        }
        request.email ? request.email.push(id.email) : request.email = [id.email];
        return request;
      }
      static addPhoneToRequest(id, request) {
        if (!validator.isPhoneNumber(id.phoneNumber)) {
          throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_PHONE_NUMBER);
        }
        request.phoneNumber ? request.phoneNumber.push(id.phoneNumber) : request.phoneNumber = [id.phoneNumber];
        return request;
      }
      static addProviderToRequest(id, request) {
        if (!validator.isNonEmptyString(id.providerId)) {
          throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_PROVIDER_ID);
        }
        if (!validator.isNonEmptyString(id.providerUid)) {
          throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_PROVIDER_UID);
        }
        const federatedUserId = {
          providerId: id.providerId,
          rawId: id.providerUid
        };
        request.federatedUserId ? request.federatedUserId.push(federatedUserId) : request.federatedUserId = [federatedUserId];
        return request;
      }
      /**
       * @param app - The app used to fetch access tokens to sign API requests.
       * @constructor
       */
      constructor(app) {
        this.app = app;
        if (typeof app !== "object" || app === null || !("options" in app)) {
          throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_ARGUMENT, "First argument passed to admin.auth() must be a valid Firebase app instance.");
        }
        this.httpClient = new AuthHttpClient(app);
      }
      /**
       * Creates a new Firebase session cookie with the specified duration that can be used for
       * session management (set as a server side session cookie with custom cookie policy).
       * The session cookie JWT will have the same payload claims as the provided ID token.
       *
       * @param idToken - The Firebase ID token to exchange for a session cookie.
       * @param expiresIn - The session cookie duration in milliseconds.
       *
       * @returns A promise that resolves on success with the created session cookie.
       */
      createSessionCookie(idToken, expiresIn) {
        const request = {
          idToken,
          // Convert to seconds.
          validDuration: Math.floor(expiresIn / 1e3)
        };
        return this.invokeRequestHandler(this.getAuthUrlBuilder(), exports.FIREBASE_AUTH_CREATE_SESSION_COOKIE, request).then((response) => response.sessionCookie);
      }
      /**
       * Looks up a user by uid.
       *
       * @param uid - The uid of the user to lookup.
       * @returns A promise that resolves with the user information.
       */
      getAccountInfoByUid(uid) {
        if (!validator.isUid(uid)) {
          return Promise.reject(new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_UID));
        }
        const request = {
          localId: [uid]
        };
        return this.invokeRequestHandler(this.getAuthUrlBuilder(), exports.FIREBASE_AUTH_GET_ACCOUNT_INFO, request);
      }
      /**
       * Looks up a user by email.
       *
       * @param email - The email of the user to lookup.
       * @returns A promise that resolves with the user information.
       */
      getAccountInfoByEmail(email) {
        if (!validator.isEmail(email)) {
          return Promise.reject(new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_EMAIL));
        }
        const request = {
          email: [email]
        };
        return this.invokeRequestHandler(this.getAuthUrlBuilder(), exports.FIREBASE_AUTH_GET_ACCOUNT_INFO, request);
      }
      /**
       * Looks up a user by phone number.
       *
       * @param phoneNumber - The phone number of the user to lookup.
       * @returns A promise that resolves with the user information.
       */
      getAccountInfoByPhoneNumber(phoneNumber) {
        if (!validator.isPhoneNumber(phoneNumber)) {
          return Promise.reject(new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_PHONE_NUMBER));
        }
        const request = {
          phoneNumber: [phoneNumber]
        };
        return this.invokeRequestHandler(this.getAuthUrlBuilder(), exports.FIREBASE_AUTH_GET_ACCOUNT_INFO, request);
      }
      getAccountInfoByFederatedUid(providerId, rawId) {
        if (!validator.isNonEmptyString(providerId) || !validator.isNonEmptyString(rawId)) {
          throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_PROVIDER_ID);
        }
        const request = {
          federatedUserId: [{
            providerId,
            rawId
          }]
        };
        return this.invokeRequestHandler(this.getAuthUrlBuilder(), exports.FIREBASE_AUTH_GET_ACCOUNT_INFO, request);
      }
      /**
       * Looks up multiple users by their identifiers (uid, email, etc).
       *
       * @param identifiers - The identifiers indicating the users
       *     to be looked up. Must have <= 100 entries.
       * @param A - promise that resolves with the set of successfully
       *     looked up users. Possibly empty if no users were looked up.
       */
      getAccountInfoByIdentifiers(identifiers) {
        if (identifiers.length === 0) {
          return Promise.resolve({ users: [] });
        } else if (identifiers.length > MAX_GET_ACCOUNTS_BATCH_SIZE) {
          throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.MAXIMUM_USER_COUNT_EXCEEDED, "`identifiers` parameter must have <= " + MAX_GET_ACCOUNTS_BATCH_SIZE + " entries.");
        }
        let request = {};
        for (const id of identifiers) {
          if ((0, identifier_1.isUidIdentifier)(id)) {
            request = _AbstractAuthRequestHandler.addUidToRequest(id, request);
          } else if ((0, identifier_1.isEmailIdentifier)(id)) {
            request = _AbstractAuthRequestHandler.addEmailToRequest(id, request);
          } else if ((0, identifier_1.isPhoneIdentifier)(id)) {
            request = _AbstractAuthRequestHandler.addPhoneToRequest(id, request);
          } else if ((0, identifier_1.isProviderIdentifier)(id)) {
            request = _AbstractAuthRequestHandler.addProviderToRequest(id, request);
          } else {
            throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_ARGUMENT, "Unrecognized identifier: " + id);
          }
        }
        return this.invokeRequestHandler(this.getAuthUrlBuilder(), exports.FIREBASE_AUTH_GET_ACCOUNTS_INFO, request);
      }
      /**
       * Exports the users (single batch only) with a size of maxResults and starting from
       * the offset as specified by pageToken.
       *
       * @param maxResults - The page size, 1000 if undefined. This is also the maximum
       *     allowed limit.
       * @param pageToken - The next page token. If not specified, returns users starting
       *     without any offset. Users are returned in the order they were created from oldest to
       *     newest, relative to the page token offset.
       * @returns A promise that resolves with the current batch of downloaded
       *     users and the next page token if available. For the last page, an empty list of users
       *     and no page token are returned.
       */
      downloadAccount(maxResults = MAX_DOWNLOAD_ACCOUNT_PAGE_SIZE, pageToken) {
        const request = {
          maxResults,
          nextPageToken: pageToken
        };
        if (typeof request.nextPageToken === "undefined") {
          delete request.nextPageToken;
        }
        return this.invokeRequestHandler(this.getAuthUrlBuilder(), exports.FIREBASE_AUTH_DOWNLOAD_ACCOUNT, request).then((response) => {
          if (!response.users) {
            response.users = [];
          }
          return response;
        });
      }
      /**
       * Imports the list of users provided to Firebase Auth. This is useful when
       * migrating from an external authentication system without having to use the Firebase CLI SDK.
       * At most, 1000 users are allowed to be imported one at a time.
       * When importing a list of password users, UserImportOptions are required to be specified.
       *
       * @param users - The list of user records to import to Firebase Auth.
       * @param options - The user import options, required when the users provided
       *     include password credentials.
       * @returns A promise that resolves when the operation completes
       *     with the result of the import. This includes the number of successful imports, the number
       *     of failed uploads and their corresponding errors.
       */
      uploadAccount(users, options) {
        const userImportBuilder = new user_import_builder_1.UserImportBuilder(users, options, (userRequest) => {
          validateCreateEditRequest(userRequest, WriteOperationType.Upload);
        });
        const request = userImportBuilder.buildRequest();
        if (validator.isArray(users) && users.length > MAX_UPLOAD_ACCOUNT_BATCH_SIZE) {
          throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.MAXIMUM_USER_COUNT_EXCEEDED, `A maximum of ${MAX_UPLOAD_ACCOUNT_BATCH_SIZE} users can be imported at once.`);
        }
        if (!request.users || request.users.length === 0) {
          return Promise.resolve(userImportBuilder.buildResponse([]));
        }
        return this.invokeRequestHandler(this.getAuthUrlBuilder(), exports.FIREBASE_AUTH_UPLOAD_ACCOUNT, request).then((response) => {
          const failedUploads = response.error || [];
          return userImportBuilder.buildResponse(failedUploads);
        });
      }
      /**
       * Deletes an account identified by a uid.
       *
       * @param uid - The uid of the user to delete.
       * @returns A promise that resolves when the user is deleted.
       */
      deleteAccount(uid) {
        if (!validator.isUid(uid)) {
          return Promise.reject(new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_UID));
        }
        const request = {
          localId: uid
        };
        return this.invokeRequestHandler(this.getAuthUrlBuilder(), exports.FIREBASE_AUTH_DELETE_ACCOUNT, request);
      }
      deleteAccounts(uids, force) {
        if (uids.length === 0) {
          return Promise.resolve({});
        } else if (uids.length > MAX_DELETE_ACCOUNTS_BATCH_SIZE) {
          throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.MAXIMUM_USER_COUNT_EXCEEDED, "`uids` parameter must have <= " + MAX_DELETE_ACCOUNTS_BATCH_SIZE + " entries.");
        }
        const request = {
          localIds: [],
          force
        };
        uids.forEach((uid) => {
          if (!validator.isUid(uid)) {
            throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_UID);
          }
          request.localIds.push(uid);
        });
        return this.invokeRequestHandler(this.getAuthUrlBuilder(), exports.FIREBASE_AUTH_BATCH_DELETE_ACCOUNTS, request);
      }
      /**
       * Sets additional developer claims on an existing user identified by provided UID.
       *
       * @param uid - The user to edit.
       * @param customUserClaims - The developer claims to set.
       * @returns A promise that resolves when the operation completes
       *     with the user id that was edited.
       */
      setCustomUserClaims(uid, customUserClaims) {
        if (!validator.isUid(uid)) {
          return Promise.reject(new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_UID));
        } else if (!validator.isObject(customUserClaims)) {
          return Promise.reject(new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_ARGUMENT, "CustomUserClaims argument must be an object or null."));
        }
        if (customUserClaims === null) {
          customUserClaims = {};
        }
        const request = {
          localId: uid,
          customAttributes: JSON.stringify(customUserClaims)
        };
        return this.invokeRequestHandler(this.getAuthUrlBuilder(), exports.FIREBASE_AUTH_SET_ACCOUNT_INFO, request).then((response) => {
          return response.localId;
        });
      }
      /**
       * Edits an existing user.
       *
       * @param uid - The user to edit.
       * @param properties - The properties to set on the user.
       * @returns A promise that resolves when the operation completes
       *     with the user id that was edited.
       */
      updateExistingAccount(uid, properties) {
        if (!validator.isUid(uid)) {
          return Promise.reject(new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_UID));
        } else if (!validator.isNonNullObject(properties)) {
          return Promise.reject(new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_ARGUMENT, "Properties argument must be a non-null object."));
        } else if (validator.isNonNullObject(properties.providerToLink)) {
          if (!validator.isNonEmptyString(properties.providerToLink.providerId)) {
            throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_ARGUMENT, "providerToLink.providerId of properties argument must be a non-empty string.");
          }
          if (!validator.isNonEmptyString(properties.providerToLink.uid)) {
            throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_ARGUMENT, "providerToLink.uid of properties argument must be a non-empty string.");
          }
        } else if (typeof properties.providersToUnlink !== "undefined") {
          if (!validator.isArray(properties.providersToUnlink)) {
            throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_ARGUMENT, "providersToUnlink of properties argument must be an array of strings.");
          }
          properties.providersToUnlink.forEach((providerId) => {
            if (!validator.isNonEmptyString(providerId)) {
              throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_ARGUMENT, "providersToUnlink of properties argument must be an array of strings.");
            }
          });
        }
        const request = (0, deep_copy_1.deepCopy)(properties);
        request.localId = uid;
        const deletableParams = {
          displayName: "DISPLAY_NAME",
          photoURL: "PHOTO_URL"
        };
        request.deleteAttribute = [];
        for (const key in deletableParams) {
          if (request[key] === null) {
            request.deleteAttribute.push(deletableParams[key]);
            delete request[key];
          }
        }
        if (request.deleteAttribute.length === 0) {
          delete request.deleteAttribute;
        }
        if (request.phoneNumber === null) {
          request.deleteProvider ? request.deleteProvider.push("phone") : request.deleteProvider = ["phone"];
          delete request.phoneNumber;
        }
        if (typeof request.providerToLink !== "undefined") {
          request.linkProviderUserInfo = (0, deep_copy_1.deepCopy)(request.providerToLink);
          delete request.providerToLink;
          request.linkProviderUserInfo.rawId = request.linkProviderUserInfo.uid;
          delete request.linkProviderUserInfo.uid;
        }
        if (typeof request.providersToUnlink !== "undefined") {
          if (!validator.isArray(request.deleteProvider)) {
            request.deleteProvider = [];
          }
          request.deleteProvider = request.deleteProvider.concat(request.providersToUnlink);
          delete request.providersToUnlink;
        }
        if (typeof request.photoURL !== "undefined") {
          request.photoUrl = request.photoURL;
          delete request.photoURL;
        }
        if (typeof request.disabled !== "undefined") {
          request.disableUser = request.disabled;
          delete request.disabled;
        }
        if (validator.isNonNullObject(request.multiFactor)) {
          if (request.multiFactor.enrolledFactors === null) {
            request.mfa = {};
          } else if (validator.isArray(request.multiFactor.enrolledFactors)) {
            request.mfa = {
              enrollments: []
            };
            try {
              request.multiFactor.enrolledFactors.forEach((multiFactorInfo) => {
                request.mfa.enrollments.push((0, user_import_builder_1.convertMultiFactorInfoToServerFormat)(multiFactorInfo));
              });
            } catch (e) {
              return Promise.reject(e);
            }
            if (request.mfa.enrollments.length === 0) {
              delete request.mfa.enrollments;
            }
          }
          delete request.multiFactor;
        }
        return this.invokeRequestHandler(this.getAuthUrlBuilder(), exports.FIREBASE_AUTH_SET_ACCOUNT_INFO, request).then((response) => {
          return response.localId;
        });
      }
      /**
       * Revokes all refresh tokens for the specified user identified by the uid provided.
       * In addition to revoking all refresh tokens for a user, all ID tokens issued
       * before revocation will also be revoked on the Auth backend. Any request with an
       * ID token generated before revocation will be rejected with a token expired error.
       * Note that due to the fact that the timestamp is stored in seconds, any tokens minted in
       * the same second as the revocation will still be valid. If there is a chance that a token
       * was minted in the last second, delay for 1 second before revoking.
       *
       * @param uid - The user whose tokens are to be revoked.
       * @returns A promise that resolves when the operation completes
       *     successfully with the user id of the corresponding user.
       */
      revokeRefreshTokens(uid) {
        if (!validator.isUid(uid)) {
          return Promise.reject(new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_UID));
        }
        const request = {
          localId: uid,
          // validSince is in UTC seconds.
          validSince: Math.floor((/* @__PURE__ */ new Date()).getTime() / 1e3)
        };
        return this.invokeRequestHandler(this.getAuthUrlBuilder(), exports.FIREBASE_AUTH_SET_ACCOUNT_INFO, request).then((response) => {
          return response.localId;
        });
      }
      /**
       * Create a new user with the properties supplied.
       *
       * @param properties - The properties to set on the user.
       * @returns A promise that resolves when the operation completes
       *     with the user id that was created.
       */
      createNewAccount(properties) {
        if (!validator.isNonNullObject(properties)) {
          return Promise.reject(new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_ARGUMENT, "Properties argument must be a non-null object."));
        }
        const request = (0, deep_copy_1.deepCopy)(properties);
        if (typeof request.photoURL !== "undefined") {
          request.photoUrl = request.photoURL;
          delete request.photoURL;
        }
        if (typeof request.uid !== "undefined") {
          request.localId = request.uid;
          delete request.uid;
        }
        if (validator.isNonNullObject(request.multiFactor)) {
          if (validator.isNonEmptyArray(request.multiFactor.enrolledFactors)) {
            const mfaInfo = [];
            try {
              request.multiFactor.enrolledFactors.forEach((multiFactorInfo) => {
                if ("enrollmentTime" in multiFactorInfo) {
                  throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_ARGUMENT, '"enrollmentTime" is not supported when adding second factors via "createUser()"');
                } else if ("uid" in multiFactorInfo) {
                  throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_ARGUMENT, '"uid" is not supported when adding second factors via "createUser()"');
                }
                mfaInfo.push((0, user_import_builder_1.convertMultiFactorInfoToServerFormat)(multiFactorInfo));
              });
            } catch (e) {
              return Promise.reject(e);
            }
            request.mfaInfo = mfaInfo;
          }
          delete request.multiFactor;
        }
        return this.invokeRequestHandler(this.getAuthUrlBuilder(), exports.FIREBASE_AUTH_SIGN_UP_NEW_USER, request).then((response) => {
          return response.localId;
        });
      }
      /**
       * Generates the out of band email action link for the email specified using the action code settings provided.
       * Returns a promise that resolves with the generated link.
       *
       * @param requestType - The request type. This could be either used for password reset,
       *     email verification, email link sign-in.
       * @param email - The email of the user the link is being sent to.
       * @param actionCodeSettings - The optional action code setings which defines whether
       *     the link is to be handled by a mobile app and the additional state information to be passed in the
       *     deep link, etc. Required when requestType === 'EMAIL_SIGNIN'
       * @param newEmail - The email address the account is being updated to.
       *     Required only for VERIFY_AND_CHANGE_EMAIL requests.
       * @returns A promise that resolves with the email action link.
       */
      getEmailActionLink(requestType, email, actionCodeSettings, newEmail) {
        let request = {
          requestType,
          email,
          returnOobLink: true,
          ...typeof newEmail !== "undefined" && { newEmail }
        };
        if (typeof actionCodeSettings === "undefined" && requestType === "EMAIL_SIGNIN") {
          return Promise.reject(new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_ARGUMENT, "`actionCodeSettings` is required when `requestType` === 'EMAIL_SIGNIN'"));
        }
        if (typeof actionCodeSettings !== "undefined" || requestType === "EMAIL_SIGNIN") {
          try {
            const builder = new action_code_settings_builder_1.ActionCodeSettingsBuilder(actionCodeSettings);
            request = (0, deep_copy_1.deepExtend)(request, builder.buildRequest());
          } catch (e) {
            return Promise.reject(e);
          }
        }
        if (requestType === "VERIFY_AND_CHANGE_EMAIL" && typeof newEmail === "undefined") {
          return Promise.reject(new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_ARGUMENT, "`newEmail` is required when `requestType` === 'VERIFY_AND_CHANGE_EMAIL'"));
        }
        return this.invokeRequestHandler(this.getAuthUrlBuilder(), FIREBASE_AUTH_GET_OOB_CODE, request).then((response) => {
          return response.oobLink;
        });
      }
      /**
       * Looks up an OIDC provider configuration by provider ID.
       *
       * @param providerId - The provider identifier of the configuration to lookup.
       * @returns A promise that resolves with the provider configuration information.
       */
      getOAuthIdpConfig(providerId) {
        if (!auth_config_1.OIDCConfig.isProviderId(providerId)) {
          return Promise.reject(new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_PROVIDER_ID));
        }
        return this.invokeRequestHandler(this.getProjectConfigUrlBuilder(), GET_OAUTH_IDP_CONFIG, {}, { providerId });
      }
      /**
       * Lists the OIDC configurations (single batch only) with a size of maxResults and starting from
       * the offset as specified by pageToken.
       *
       * @param maxResults - The page size, 100 if undefined. This is also the maximum
       *     allowed limit.
       * @param pageToken - The next page token. If not specified, returns OIDC configurations
       *     without any offset. Configurations are returned in the order they were created from oldest to
       *     newest, relative to the page token offset.
       * @returns A promise that resolves with the current batch of downloaded
       *     OIDC configurations and the next page token if available. For the last page, an empty list of provider
       *     configuration and no page token are returned.
       */
      listOAuthIdpConfigs(maxResults = MAX_LIST_PROVIDER_CONFIGURATION_PAGE_SIZE, pageToken) {
        const request = {
          pageSize: maxResults
        };
        if (typeof pageToken !== "undefined") {
          request.pageToken = pageToken;
        }
        return this.invokeRequestHandler(this.getProjectConfigUrlBuilder(), LIST_OAUTH_IDP_CONFIGS, request).then((response) => {
          if (!response.oauthIdpConfigs) {
            response.oauthIdpConfigs = [];
            delete response.nextPageToken;
          }
          return response;
        });
      }
      /**
       * Deletes an OIDC configuration identified by a providerId.
       *
       * @param providerId - The identifier of the OIDC configuration to delete.
       * @returns A promise that resolves when the OIDC provider is deleted.
       */
      deleteOAuthIdpConfig(providerId) {
        if (!auth_config_1.OIDCConfig.isProviderId(providerId)) {
          return Promise.reject(new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_PROVIDER_ID));
        }
        return this.invokeRequestHandler(this.getProjectConfigUrlBuilder(), DELETE_OAUTH_IDP_CONFIG, {}, { providerId }).then(() => {
        });
      }
      /**
       * Creates a new OIDC provider configuration with the properties provided.
       *
       * @param options - The properties to set on the new OIDC provider configuration to be created.
       * @returns A promise that resolves with the newly created OIDC
       *     configuration.
       */
      createOAuthIdpConfig(options) {
        let request;
        try {
          request = auth_config_1.OIDCConfig.buildServerRequest(options) || {};
        } catch (e) {
          return Promise.reject(e);
        }
        const providerId = options.providerId;
        return this.invokeRequestHandler(this.getProjectConfigUrlBuilder(), CREATE_OAUTH_IDP_CONFIG, request, { providerId }).then((response) => {
          if (!auth_config_1.OIDCConfig.getProviderIdFromResourceName(response.name)) {
            throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INTERNAL_ERROR, "INTERNAL ASSERT FAILED: Unable to create new OIDC provider configuration");
          }
          return response;
        });
      }
      /**
       * Updates an existing OIDC provider configuration with the properties provided.
       *
       * @param providerId - The provider identifier of the OIDC configuration to update.
       * @param options - The properties to update on the existing configuration.
       * @returns A promise that resolves with the modified provider
       *     configuration.
       */
      updateOAuthIdpConfig(providerId, options) {
        if (!auth_config_1.OIDCConfig.isProviderId(providerId)) {
          return Promise.reject(new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_PROVIDER_ID));
        }
        let request;
        try {
          request = auth_config_1.OIDCConfig.buildServerRequest(options, true) || {};
        } catch (e) {
          return Promise.reject(e);
        }
        const updateMask = utils.generateUpdateMask(request);
        return this.invokeRequestHandler(this.getProjectConfigUrlBuilder(), UPDATE_OAUTH_IDP_CONFIG, request, { providerId, updateMask: updateMask.join(",") }).then((response) => {
          if (!auth_config_1.OIDCConfig.getProviderIdFromResourceName(response.name)) {
            throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INTERNAL_ERROR, "INTERNAL ASSERT FAILED: Unable to update OIDC provider configuration");
          }
          return response;
        });
      }
      /**
       * Looks up an SAML provider configuration by provider ID.
       *
       * @param providerId - The provider identifier of the configuration to lookup.
       * @returns A promise that resolves with the provider configuration information.
       */
      getInboundSamlConfig(providerId) {
        if (!auth_config_1.SAMLConfig.isProviderId(providerId)) {
          return Promise.reject(new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_PROVIDER_ID));
        }
        return this.invokeRequestHandler(this.getProjectConfigUrlBuilder(), GET_INBOUND_SAML_CONFIG, {}, { providerId });
      }
      /**
       * Lists the SAML configurations (single batch only) with a size of maxResults and starting from
       * the offset as specified by pageToken.
       *
       * @param maxResults - The page size, 100 if undefined. This is also the maximum
       *     allowed limit.
       * @param pageToken - The next page token. If not specified, returns SAML configurations starting
       *     without any offset. Configurations are returned in the order they were created from oldest to
       *     newest, relative to the page token offset.
       * @returns A promise that resolves with the current batch of downloaded
       *     SAML configurations and the next page token if available. For the last page, an empty list of provider
       *     configuration and no page token are returned.
       */
      listInboundSamlConfigs(maxResults = MAX_LIST_PROVIDER_CONFIGURATION_PAGE_SIZE, pageToken) {
        const request = {
          pageSize: maxResults
        };
        if (typeof pageToken !== "undefined") {
          request.pageToken = pageToken;
        }
        return this.invokeRequestHandler(this.getProjectConfigUrlBuilder(), LIST_INBOUND_SAML_CONFIGS, request).then((response) => {
          if (!response.inboundSamlConfigs) {
            response.inboundSamlConfigs = [];
            delete response.nextPageToken;
          }
          return response;
        });
      }
      /**
       * Deletes a SAML configuration identified by a providerId.
       *
       * @param providerId - The identifier of the SAML configuration to delete.
       * @returns A promise that resolves when the SAML provider is deleted.
       */
      deleteInboundSamlConfig(providerId) {
        if (!auth_config_1.SAMLConfig.isProviderId(providerId)) {
          return Promise.reject(new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_PROVIDER_ID));
        }
        return this.invokeRequestHandler(this.getProjectConfigUrlBuilder(), DELETE_INBOUND_SAML_CONFIG, {}, { providerId }).then(() => {
        });
      }
      /**
       * Creates a new SAML provider configuration with the properties provided.
       *
       * @param options - The properties to set on the new SAML provider configuration to be created.
       * @returns A promise that resolves with the newly created SAML
       *     configuration.
       */
      createInboundSamlConfig(options) {
        let request;
        try {
          request = auth_config_1.SAMLConfig.buildServerRequest(options) || {};
        } catch (e) {
          return Promise.reject(e);
        }
        const providerId = options.providerId;
        return this.invokeRequestHandler(this.getProjectConfigUrlBuilder(), CREATE_INBOUND_SAML_CONFIG, request, { providerId }).then((response) => {
          if (!auth_config_1.SAMLConfig.getProviderIdFromResourceName(response.name)) {
            throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INTERNAL_ERROR, "INTERNAL ASSERT FAILED: Unable to create new SAML provider configuration");
          }
          return response;
        });
      }
      /**
       * Updates an existing SAML provider configuration with the properties provided.
       *
       * @param providerId - The provider identifier of the SAML configuration to update.
       * @param options - The properties to update on the existing configuration.
       * @returns A promise that resolves with the modified provider
       *     configuration.
       */
      updateInboundSamlConfig(providerId, options) {
        if (!auth_config_1.SAMLConfig.isProviderId(providerId)) {
          return Promise.reject(new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_PROVIDER_ID));
        }
        let request;
        try {
          request = auth_config_1.SAMLConfig.buildServerRequest(options, true) || {};
        } catch (e) {
          return Promise.reject(e);
        }
        const updateMask = utils.generateUpdateMask(request);
        return this.invokeRequestHandler(this.getProjectConfigUrlBuilder(), UPDATE_INBOUND_SAML_CONFIG, request, { providerId, updateMask: updateMask.join(",") }).then((response) => {
          if (!auth_config_1.SAMLConfig.getProviderIdFromResourceName(response.name)) {
            throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INTERNAL_ERROR, "INTERNAL ASSERT FAILED: Unable to update SAML provider configuration");
          }
          return response;
        });
      }
      /**
       * Invokes the request handler based on the API settings object passed.
       *
       * @param urlBuilder - The URL builder for Auth endpoints.
       * @param apiSettings - The API endpoint settings to apply to request and response.
       * @param requestData - The request data.
       * @param additionalResourceParams - Additional resource related params if needed.
       * @returns A promise that resolves with the response.
       */
      invokeRequestHandler(urlBuilder, apiSettings, requestData, additionalResourceParams) {
        return urlBuilder.getUrl(apiSettings.getEndpoint(), additionalResourceParams).then((url) => {
          if (requestData) {
            const requestValidator = apiSettings.getRequestValidator();
            requestValidator(requestData);
          }
          const req = {
            method: apiSettings.getHttpMethod(),
            url,
            headers: FIREBASE_AUTH_HEADERS,
            data: requestData,
            timeout: FIREBASE_AUTH_TIMEOUT
          };
          return this.httpClient.send(req);
        }).then((response) => {
          const responseValidator = apiSettings.getResponseValidator();
          responseValidator(response.data);
          return response.data;
        }).catch((err) => {
          if (err instanceof api_request_1.RequestResponseError) {
            const error = err.response.data;
            const errorCode = _AbstractAuthRequestHandler.getErrorCode(error);
            if (!errorCode) {
              throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INTERNAL_ERROR, "Error returned from server: " + error + ". Additionally, an internal error occurred while attempting to extract the errorcode from the error.");
            }
            throw error_1.FirebaseAuthError.fromServerError(
              errorCode,
              /* message */
              void 0,
              error
            );
          }
          throw err;
        });
      }
      /**
       * @returns The current Auth user management resource URL builder.
       */
      getAuthUrlBuilder() {
        if (!this.authUrlBuilder) {
          this.authUrlBuilder = this.newAuthUrlBuilder();
        }
        return this.authUrlBuilder;
      }
      /**
       * @returns The current project config resource URL builder.
       */
      getProjectConfigUrlBuilder() {
        if (!this.projectConfigUrlBuilder) {
          this.projectConfigUrlBuilder = this.newProjectConfigUrlBuilder();
        }
        return this.projectConfigUrlBuilder;
      }
    };
    exports.AbstractAuthRequestHandler = AbstractAuthRequestHandler;
    var GET_PROJECT_CONFIG = new api_request_1.ApiSettings("/config", "GET").setResponseValidator((response) => {
      if (!validator.isNonEmptyString(response.name)) {
        throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INTERNAL_ERROR, "INTERNAL ASSERT FAILED: Unable to get project config");
      }
    });
    var UPDATE_PROJECT_CONFIG = new api_request_1.ApiSettings("/config?updateMask={updateMask}", "PATCH").setResponseValidator((response) => {
      if (!validator.isNonEmptyString(response.name)) {
        throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INTERNAL_ERROR, "INTERNAL ASSERT FAILED: Unable to update project config");
      }
    });
    var GET_TENANT = new api_request_1.ApiSettings("/tenants/{tenantId}", "GET").setResponseValidator((response) => {
      if (!validator.isNonEmptyString(response.name)) {
        throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INTERNAL_ERROR, "INTERNAL ASSERT FAILED: Unable to get tenant");
      }
    });
    var DELETE_TENANT = new api_request_1.ApiSettings("/tenants/{tenantId}", "DELETE");
    var UPDATE_TENANT = new api_request_1.ApiSettings("/tenants/{tenantId}?updateMask={updateMask}", "PATCH").setResponseValidator((response) => {
      if (!validator.isNonEmptyString(response.name) || !tenant_1.Tenant.getTenantIdFromResourceName(response.name)) {
        throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INTERNAL_ERROR, "INTERNAL ASSERT FAILED: Unable to update tenant");
      }
    });
    var LIST_TENANTS = new api_request_1.ApiSettings("/tenants", "GET").setRequestValidator((request) => {
      if (typeof request.pageToken !== "undefined" && !validator.isNonEmptyString(request.pageToken)) {
        throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_PAGE_TOKEN);
      }
      if (!validator.isNumber(request.pageSize) || request.pageSize <= 0 || request.pageSize > MAX_LIST_TENANT_PAGE_SIZE) {
        throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_ARGUMENT, `Required "maxResults" must be a positive non-zero number that does not exceed the allowed ${MAX_LIST_TENANT_PAGE_SIZE}.`);
      }
    });
    var CREATE_TENANT = new api_request_1.ApiSettings("/tenants", "POST").setResponseValidator((response) => {
      if (!validator.isNonEmptyString(response.name) || !tenant_1.Tenant.getTenantIdFromResourceName(response.name)) {
        throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INTERNAL_ERROR, "INTERNAL ASSERT FAILED: Unable to create new tenant");
      }
    });
    var AuthRequestHandler = class extends AbstractAuthRequestHandler {
      /**
       * The FirebaseAuthRequestHandler constructor used to initialize an instance using a FirebaseApp.
       *
       * @param app - The app used to fetch access tokens to sign API requests.
       * @constructor
       */
      constructor(app) {
        super(app);
        this.authResourceUrlBuilder = new AuthResourceUrlBuilder(app, "v2");
      }
      /**
       * @returns A new Auth user management resource URL builder instance.
       */
      newAuthUrlBuilder() {
        return new AuthResourceUrlBuilder(this.app, "v1");
      }
      /**
       * @returns A new project config resource URL builder instance.
       */
      newProjectConfigUrlBuilder() {
        return new AuthResourceUrlBuilder(this.app, "v2");
      }
      /**
       * Get the current project's config
       * @returns A promise that resolves with the project config information.
       */
      getProjectConfig() {
        return this.invokeRequestHandler(this.authResourceUrlBuilder, GET_PROJECT_CONFIG, {}, {}).then((response) => {
          return response;
        });
      }
      /**
       * Update the current project's config.
       * @returns A promise that resolves with the project config information.
       */
      updateProjectConfig(options) {
        try {
          const request = project_config_1.ProjectConfig.buildServerRequest(options);
          const updateMask = utils.generateUpdateMask(request);
          return this.invokeRequestHandler(this.authResourceUrlBuilder, UPDATE_PROJECT_CONFIG, request, { updateMask: updateMask.join(",") }).then((response) => {
            return response;
          });
        } catch (e) {
          return Promise.reject(e);
        }
      }
      /**
       * Looks up a tenant by tenant ID.
       *
       * @param tenantId - The tenant identifier of the tenant to lookup.
       * @returns A promise that resolves with the tenant information.
       */
      getTenant(tenantId) {
        if (!validator.isNonEmptyString(tenantId)) {
          return Promise.reject(new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_TENANT_ID));
        }
        return this.invokeRequestHandler(this.authResourceUrlBuilder, GET_TENANT, {}, { tenantId }).then((response) => {
          return response;
        });
      }
      /**
       * Exports the tenants (single batch only) with a size of maxResults and starting from
       * the offset as specified by pageToken.
       *
       * @param maxResults - The page size, 1000 if undefined. This is also the maximum
       *     allowed limit.
       * @param pageToken - The next page token. If not specified, returns tenants starting
       *     without any offset. Tenants are returned in the order they were created from oldest to
       *     newest, relative to the page token offset.
       * @returns A promise that resolves with the current batch of downloaded
       *     tenants and the next page token if available. For the last page, an empty list of tenants
       *     and no page token are returned.
       */
      listTenants(maxResults = MAX_LIST_TENANT_PAGE_SIZE, pageToken) {
        const request = {
          pageSize: maxResults,
          pageToken
        };
        if (typeof request.pageToken === "undefined") {
          delete request.pageToken;
        }
        return this.invokeRequestHandler(this.authResourceUrlBuilder, LIST_TENANTS, request).then((response) => {
          if (!response.tenants) {
            response.tenants = [];
            delete response.nextPageToken;
          }
          return response;
        });
      }
      /**
       * Deletes a tenant identified by a tenantId.
       *
       * @param tenantId - The identifier of the tenant to delete.
       * @returns A promise that resolves when the tenant is deleted.
       */
      deleteTenant(tenantId) {
        if (!validator.isNonEmptyString(tenantId)) {
          return Promise.reject(new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_TENANT_ID));
        }
        return this.invokeRequestHandler(this.authResourceUrlBuilder, DELETE_TENANT, void 0, { tenantId }).then(() => {
        });
      }
      /**
       * Creates a new tenant with the properties provided.
       *
       * @param tenantOptions - The properties to set on the new tenant to be created.
       * @returns A promise that resolves with the newly created tenant object.
       */
      createTenant(tenantOptions) {
        try {
          const request = tenant_1.Tenant.buildServerRequest(tenantOptions, true);
          return this.invokeRequestHandler(this.authResourceUrlBuilder, CREATE_TENANT, request).then((response) => {
            return response;
          });
        } catch (e) {
          return Promise.reject(e);
        }
      }
      /**
       * Updates an existing tenant with the properties provided.
       *
       * @param tenantId - The tenant identifier of the tenant to update.
       * @param tenantOptions - The properties to update on the existing tenant.
       * @returns A promise that resolves with the modified tenant object.
       */
      updateTenant(tenantId, tenantOptions) {
        if (!validator.isNonEmptyString(tenantId)) {
          return Promise.reject(new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_TENANT_ID));
        }
        try {
          const request = tenant_1.Tenant.buildServerRequest(tenantOptions, false);
          const updateMask = utils.generateUpdateMask(request, ["testPhoneNumbers"]);
          return this.invokeRequestHandler(this.authResourceUrlBuilder, UPDATE_TENANT, request, { tenantId, updateMask: updateMask.join(",") }).then((response) => {
            return response;
          });
        } catch (e) {
          return Promise.reject(e);
        }
      }
    };
    exports.AuthRequestHandler = AuthRequestHandler;
    var TenantAwareAuthRequestHandler = class extends AbstractAuthRequestHandler {
      /**
       * The FirebaseTenantRequestHandler constructor used to initialize an instance using a
       * FirebaseApp and a tenant ID.
       *
       * @param app - The app used to fetch access tokens to sign API requests.
       * @param tenantId - The request handler's tenant ID.
       * @constructor
       */
      constructor(app, tenantId) {
        super(app);
        this.tenantId = tenantId;
      }
      /**
       * @returns A new Auth user management resource URL builder instance.
       */
      newAuthUrlBuilder() {
        return new TenantAwareAuthResourceUrlBuilder(this.app, "v1", this.tenantId);
      }
      /**
       * @returns A new project config resource URL builder instance.
       */
      newProjectConfigUrlBuilder() {
        return new TenantAwareAuthResourceUrlBuilder(this.app, "v2", this.tenantId);
      }
      /**
       * Imports the list of users provided to Firebase Auth. This is useful when
       * migrating from an external authentication system without having to use the Firebase CLI SDK.
       * At most, 1000 users are allowed to be imported one at a time.
       * When importing a list of password users, UserImportOptions are required to be specified.
       *
       * Overrides the superclass methods by adding an additional check to match tenant IDs of
       * imported user records if present.
       *
       * @param users - The list of user records to import to Firebase Auth.
       * @param options - The user import options, required when the users provided
       *     include password credentials.
       * @returns A promise that resolves when the operation completes
       *     with the result of the import. This includes the number of successful imports, the number
       *     of failed uploads and their corresponding errors.
       */
      uploadAccount(users, options) {
        users.forEach((user, index) => {
          if (validator.isNonEmptyString(user.tenantId) && user.tenantId !== this.tenantId) {
            throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.MISMATCHING_TENANT_ID, `UserRecord of index "${index}" has mismatching tenant ID "${user.tenantId}"`);
          }
        });
        return super.uploadAccount(users, options);
      }
    };
    exports.TenantAwareAuthRequestHandler = TenantAwareAuthRequestHandler;
    function emulatorHost() {
      return process.env.FIREBASE_AUTH_EMULATOR_HOST;
    }
    function useEmulator() {
      return !!emulatorHost();
    }
    exports.useEmulator = useEmulator;
  }
});

// ../../app/node_modules/firebase-admin/lib/auth/token-generator.js
var require_token_generator2 = __commonJS({
  "../../app/node_modules/firebase-admin/lib/auth/token-generator.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.handleCryptoSignerError = exports.FirebaseTokenGenerator = exports.EmulatedSigner = exports.BLACKLISTED_CLAIMS = void 0;
    var error_1 = require_error();
    var crypto_signer_1 = require_crypto_signer();
    var validator = require_validator();
    var utils_1 = require_utils();
    var ALGORITHM_NONE = "none";
    var ONE_HOUR_IN_SECONDS = 60 * 60;
    exports.BLACKLISTED_CLAIMS = [
      "acr",
      "amr",
      "at_hash",
      "aud",
      "auth_time",
      "azp",
      "cnf",
      "c_hash",
      "exp",
      "iat",
      "iss",
      "jti",
      "nbf",
      "nonce"
    ];
    var FIREBASE_AUDIENCE = "https://identitytoolkit.googleapis.com/google.identity.identitytoolkit.v1.IdentityToolkit";
    var EmulatedSigner = class {
      constructor() {
        this.algorithm = ALGORITHM_NONE;
      }
      /**
       * @inheritDoc
       */
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      sign(buffer) {
        return Promise.resolve(Buffer.from(""));
      }
      /**
       * @inheritDoc
       */
      getAccountId() {
        return Promise.resolve("firebase-auth-emulator@example.com");
      }
    };
    exports.EmulatedSigner = EmulatedSigner;
    var FirebaseTokenGenerator = class {
      /**
       * @param tenantId - The tenant ID to use for the generated Firebase Auth
       *     Custom token. If absent, then no tenant ID claim will be set in the
       *     resulting JWT.
       */
      constructor(signer, tenantId) {
        this.tenantId = tenantId;
        if (!validator.isNonNullObject(signer)) {
          throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_CREDENTIAL, "INTERNAL ASSERT: Must provide a CryptoSigner to use FirebaseTokenGenerator.");
        }
        if (typeof this.tenantId !== "undefined" && !validator.isNonEmptyString(this.tenantId)) {
          throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_ARGUMENT, "`tenantId` argument must be a non-empty string.");
        }
        this.signer = signer;
      }
      /**
       * Creates a new Firebase Auth Custom token.
       *
       * @param uid - The user ID to use for the generated Firebase Auth Custom token.
       * @param developerClaims - Optional developer claims to include in the generated Firebase
       *     Auth Custom token.
       * @returns A Promise fulfilled with a Firebase Auth Custom token signed with a
       *     service account key and containing the provided payload.
       */
      createCustomToken(uid, developerClaims) {
        let errorMessage;
        if (!validator.isNonEmptyString(uid)) {
          errorMessage = "`uid` argument must be a non-empty string uid.";
        } else if (uid.length > 128) {
          errorMessage = "`uid` argument must a uid with less than or equal to 128 characters.";
        } else if (!this.isDeveloperClaimsValid_(developerClaims)) {
          errorMessage = "`developerClaims` argument must be a valid, non-null object containing the developer claims.";
        }
        if (errorMessage) {
          throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_ARGUMENT, errorMessage);
        }
        const claims = {};
        if (typeof developerClaims !== "undefined") {
          for (const key in developerClaims) {
            if (Object.prototype.hasOwnProperty.call(developerClaims, key)) {
              if (exports.BLACKLISTED_CLAIMS.indexOf(key) !== -1) {
                throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_ARGUMENT, `Developer claim "${key}" is reserved and cannot be specified.`);
              }
              claims[key] = developerClaims[key];
            }
          }
        }
        return this.signer.getAccountId().then((account) => {
          const header = {
            alg: this.signer.algorithm,
            typ: "JWT"
          };
          const iat = Math.floor(Date.now() / 1e3);
          const body = {
            aud: FIREBASE_AUDIENCE,
            iat,
            exp: iat + ONE_HOUR_IN_SECONDS,
            iss: account,
            sub: account,
            uid
          };
          if (this.tenantId) {
            body.tenant_id = this.tenantId;
          }
          if (Object.keys(claims).length > 0) {
            body.claims = claims;
          }
          const token = `${this.encodeSegment(header)}.${this.encodeSegment(body)}`;
          const signPromise = this.signer.sign(Buffer.from(token));
          return Promise.all([token, signPromise]);
        }).then(([token, signature]) => {
          return `${token}.${this.encodeSegment(signature)}`;
        }).catch((err) => {
          throw handleCryptoSignerError(err);
        });
      }
      encodeSegment(segment) {
        const buffer = segment instanceof Buffer ? segment : Buffer.from(JSON.stringify(segment));
        return (0, utils_1.toWebSafeBase64)(buffer).replace(/=+$/, "");
      }
      /**
       * Returns whether or not the provided developer claims are valid.
       *
       * @param developerClaims - Optional developer claims to validate.
       * @returns True if the provided claims are valid; otherwise, false.
       */
      // eslint-disable-next-line @typescript-eslint/naming-convention
      isDeveloperClaimsValid_(developerClaims) {
        if (typeof developerClaims === "undefined") {
          return true;
        }
        return validator.isNonNullObject(developerClaims);
      }
    };
    exports.FirebaseTokenGenerator = FirebaseTokenGenerator;
    function handleCryptoSignerError(err) {
      if (!(err instanceof crypto_signer_1.CryptoSignerError)) {
        return err;
      }
      if (err.code === crypto_signer_1.CryptoSignerErrorCode.SERVER_ERROR && validator.isNonNullObject(err.cause)) {
        const httpError = err.cause;
        const errorResponse = httpError.response.data;
        if (validator.isNonNullObject(errorResponse) && errorResponse.error) {
          const errorCode = errorResponse.error.status;
          const description = "Please refer to https://firebase.google.com/docs/auth/admin/create-custom-tokens for more details on how to use and troubleshoot this feature.";
          const errorMsg = `${errorResponse.error.message}; ${description}`;
          return error_1.FirebaseAuthError.fromServerError(errorCode, errorMsg, errorResponse);
        }
        return new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INTERNAL_ERROR, "Error returned from server: " + errorResponse + ". Additionally, an internal error occurred while attempting to extract the errorcode from the error.");
      }
      return new error_1.FirebaseAuthError(mapToAuthClientErrorCode(err.code), err.message);
    }
    exports.handleCryptoSignerError = handleCryptoSignerError;
    function mapToAuthClientErrorCode(code) {
      switch (code) {
        case crypto_signer_1.CryptoSignerErrorCode.INVALID_CREDENTIAL:
          return error_1.AuthClientErrorCode.INVALID_CREDENTIAL;
        case crypto_signer_1.CryptoSignerErrorCode.INVALID_ARGUMENT:
          return error_1.AuthClientErrorCode.INVALID_ARGUMENT;
        default:
          return error_1.AuthClientErrorCode.INTERNAL_ERROR;
      }
    }
  }
});

// ../../app/node_modules/firebase-admin/lib/auth/token-verifier.js
var require_token_verifier2 = __commonJS({
  "../../app/node_modules/firebase-admin/lib/auth/token-verifier.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.createSessionCookieVerifier = exports.createAuthBlockingTokenVerifier = exports.createIdTokenVerifier = exports.FirebaseTokenVerifier = exports.SESSION_COOKIE_INFO = exports.AUTH_BLOCKING_TOKEN_INFO = exports.ID_TOKEN_INFO = void 0;
    var error_1 = require_error();
    var util = require_utils();
    var validator = require_validator();
    var jwt_1 = require_jwt();
    var FIREBASE_AUDIENCE = "https://identitytoolkit.googleapis.com/google.identity.identitytoolkit.v1.IdentityToolkit";
    var CLIENT_CERT_URL = "https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com";
    var SESSION_COOKIE_CERT_URL = "https://www.googleapis.com/identitytoolkit/v3/relyingparty/publicKeys";
    var EMULATOR_VERIFIER = new jwt_1.EmulatorSignatureVerifier();
    exports.ID_TOKEN_INFO = {
      url: "https://firebase.google.com/docs/auth/admin/verify-id-tokens",
      verifyApiName: "verifyIdToken()",
      jwtName: "Firebase ID token",
      shortName: "ID token",
      expiredErrorCode: error_1.AuthClientErrorCode.ID_TOKEN_EXPIRED
    };
    exports.AUTH_BLOCKING_TOKEN_INFO = {
      url: "https://cloud.google.com/identity-platform/docs/blocking-functions",
      verifyApiName: "_verifyAuthBlockingToken()",
      jwtName: "Firebase Auth Blocking token",
      shortName: "Auth Blocking token",
      expiredErrorCode: error_1.AuthClientErrorCode.AUTH_BLOCKING_TOKEN_EXPIRED
    };
    exports.SESSION_COOKIE_INFO = {
      url: "https://firebase.google.com/docs/auth/admin/manage-cookies",
      verifyApiName: "verifySessionCookie()",
      jwtName: "Firebase session cookie",
      shortName: "session cookie",
      expiredErrorCode: error_1.AuthClientErrorCode.SESSION_COOKIE_EXPIRED
    };
    var FirebaseTokenVerifier = class {
      constructor(clientCertUrl, issuer, tokenInfo, app) {
        this.issuer = issuer;
        this.tokenInfo = tokenInfo;
        this.app = app;
        if (!validator.isURL(clientCertUrl)) {
          throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_ARGUMENT, "The provided public client certificate URL is an invalid URL.");
        } else if (!validator.isURL(issuer)) {
          throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_ARGUMENT, "The provided JWT issuer is an invalid URL.");
        } else if (!validator.isNonNullObject(tokenInfo)) {
          throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_ARGUMENT, "The provided JWT information is not an object or null.");
        } else if (!validator.isURL(tokenInfo.url)) {
          throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_ARGUMENT, "The provided JWT verification documentation URL is invalid.");
        } else if (!validator.isNonEmptyString(tokenInfo.verifyApiName)) {
          throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_ARGUMENT, "The JWT verify API name must be a non-empty string.");
        } else if (!validator.isNonEmptyString(tokenInfo.jwtName)) {
          throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_ARGUMENT, "The JWT public full name must be a non-empty string.");
        } else if (!validator.isNonEmptyString(tokenInfo.shortName)) {
          throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_ARGUMENT, "The JWT public short name must be a non-empty string.");
        } else if (!validator.isNonNullObject(tokenInfo.expiredErrorCode) || !("code" in tokenInfo.expiredErrorCode)) {
          throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_ARGUMENT, "The JWT expiration error code must be a non-null ErrorInfo object.");
        }
        this.shortNameArticle = tokenInfo.shortName.charAt(0).match(/[aeiou]/i) ? "an" : "a";
        this.signatureVerifier = jwt_1.PublicKeySignatureVerifier.withCertificateUrl(clientCertUrl, app.options.httpAgent);
      }
      /**
       * Verifies the format and signature of a Firebase Auth JWT token.
       *
       * @param jwtToken - The Firebase Auth JWT token to verify.
       * @param isEmulator - Whether to accept Auth Emulator tokens.
       * @returns A promise fulfilled with the decoded claims of the Firebase Auth ID token.
       */
      verifyJWT(jwtToken, isEmulator = false) {
        if (!validator.isString(jwtToken)) {
          throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_ARGUMENT, `First argument to ${this.tokenInfo.verifyApiName} must be a ${this.tokenInfo.jwtName} string.`);
        }
        return this.ensureProjectId().then((projectId) => {
          return this.decodeAndVerify(jwtToken, projectId, isEmulator);
        }).then((decoded) => {
          const decodedIdToken = decoded.payload;
          decodedIdToken.uid = decodedIdToken.sub;
          return decodedIdToken;
        });
      }
      /** @alpha */
      // eslint-disable-next-line @typescript-eslint/naming-convention
      _verifyAuthBlockingToken(jwtToken, isEmulator, audience) {
        if (!validator.isString(jwtToken)) {
          throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_ARGUMENT, `First argument to ${this.tokenInfo.verifyApiName} must be a ${this.tokenInfo.jwtName} string.`);
        }
        return this.ensureProjectId().then((projectId) => {
          if (typeof audience === "undefined") {
            audience = `${projectId}.cloudfunctions.net/`;
          }
          return this.decodeAndVerify(jwtToken, projectId, isEmulator, audience);
        }).then((decoded) => {
          const decodedAuthBlockingToken = decoded.payload;
          decodedAuthBlockingToken.uid = decodedAuthBlockingToken.sub;
          return decodedAuthBlockingToken;
        });
      }
      ensureProjectId() {
        return util.findProjectId(this.app).then((projectId) => {
          if (!validator.isNonEmptyString(projectId)) {
            throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_CREDENTIAL, `Must initialize app with a cert credential or set your Firebase project ID as the GOOGLE_CLOUD_PROJECT environment variable to call ${this.tokenInfo.verifyApiName}.`);
          }
          return Promise.resolve(projectId);
        });
      }
      decodeAndVerify(token, projectId, isEmulator, audience) {
        return this.safeDecode(token).then((decodedToken) => {
          this.verifyContent(decodedToken, projectId, isEmulator, audience);
          return this.verifySignature(token, isEmulator).then(() => decodedToken);
        });
      }
      safeDecode(jwtToken) {
        return (0, jwt_1.decodeJwt)(jwtToken).catch((err) => {
          if (err.code === jwt_1.JwtErrorCode.INVALID_ARGUMENT) {
            const verifyJwtTokenDocsMessage = ` See ${this.tokenInfo.url} for details on how to retrieve ${this.shortNameArticle} ${this.tokenInfo.shortName}.`;
            const errorMessage = `Decoding ${this.tokenInfo.jwtName} failed. Make sure you passed the entire string JWT which represents ${this.shortNameArticle} ${this.tokenInfo.shortName}.` + verifyJwtTokenDocsMessage;
            throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_ARGUMENT, errorMessage);
          }
          throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INTERNAL_ERROR, err.message);
        });
      }
      /**
       * Verifies the content of a Firebase Auth JWT.
       *
       * @param fullDecodedToken - The decoded JWT.
       * @param projectId - The Firebase Project Id.
       * @param isEmulator - Whether the token is an Emulator token.
       */
      verifyContent(fullDecodedToken, projectId, isEmulator, audience) {
        const header = fullDecodedToken && fullDecodedToken.header;
        const payload = fullDecodedToken && fullDecodedToken.payload;
        const projectIdMatchMessage = ` Make sure the ${this.tokenInfo.shortName} comes from the same Firebase project as the service account used to authenticate this SDK.`;
        const verifyJwtTokenDocsMessage = ` See ${this.tokenInfo.url} for details on how to retrieve ${this.shortNameArticle} ${this.tokenInfo.shortName}.`;
        let errorMessage;
        if (!isEmulator && typeof header.kid === "undefined") {
          const isCustomToken = payload.aud === FIREBASE_AUDIENCE;
          const isLegacyCustomToken = header.alg === "HS256" && payload.v === 0 && "d" in payload && "uid" in payload.d;
          if (isCustomToken) {
            errorMessage = `${this.tokenInfo.verifyApiName} expects ${this.shortNameArticle} ${this.tokenInfo.shortName}, but was given a custom token.`;
          } else if (isLegacyCustomToken) {
            errorMessage = `${this.tokenInfo.verifyApiName} expects ${this.shortNameArticle} ${this.tokenInfo.shortName}, but was given a legacy custom token.`;
          } else {
            errorMessage = `${this.tokenInfo.jwtName} has no "kid" claim.`;
          }
          errorMessage += verifyJwtTokenDocsMessage;
        } else if (!isEmulator && header.alg !== jwt_1.ALGORITHM_RS256) {
          errorMessage = `${this.tokenInfo.jwtName} has incorrect algorithm. Expected "` + jwt_1.ALGORITHM_RS256 + '" but got "' + header.alg + '".' + verifyJwtTokenDocsMessage;
        } else if (typeof audience !== "undefined" && !payload.aud.includes(audience)) {
          errorMessage = `${this.tokenInfo.jwtName} has incorrect "aud" (audience) claim. Expected "` + audience + '" but got "' + payload.aud + '".' + verifyJwtTokenDocsMessage;
        } else if (typeof audience === "undefined" && payload.aud !== projectId) {
          errorMessage = `${this.tokenInfo.jwtName} has incorrect "aud" (audience) claim. Expected "` + projectId + '" but got "' + payload.aud + '".' + projectIdMatchMessage + verifyJwtTokenDocsMessage;
        } else if (payload.iss !== this.issuer + projectId) {
          errorMessage = `${this.tokenInfo.jwtName} has incorrect "iss" (issuer) claim. Expected "${this.issuer}` + projectId + '" but got "' + payload.iss + '".' + projectIdMatchMessage + verifyJwtTokenDocsMessage;
        } else if (!(payload.event_type !== void 0 && (payload.event_type === "beforeSendSms" || payload.event_type === "beforeSendEmail"))) {
          if (typeof payload.sub !== "string") {
            errorMessage = `${this.tokenInfo.jwtName} has no "sub" (subject) claim.` + verifyJwtTokenDocsMessage;
          } else if (payload.sub === "") {
            errorMessage = `${this.tokenInfo.jwtName} has an empty "sub" (subject) claim.` + verifyJwtTokenDocsMessage;
          } else if (payload.sub.length > 128) {
            errorMessage = `${this.tokenInfo.jwtName} has a "sub" (subject) claim longer than 128 characters.` + verifyJwtTokenDocsMessage;
          }
        }
        if (errorMessage) {
          throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_ARGUMENT, errorMessage);
        }
      }
      verifySignature(jwtToken, isEmulator) {
        const verifier = isEmulator ? EMULATOR_VERIFIER : this.signatureVerifier;
        return verifier.verify(jwtToken).catch((error) => {
          throw this.mapJwtErrorToAuthError(error);
        });
      }
      /**
       * Maps JwtError to FirebaseAuthError
       *
       * @param error - JwtError to be mapped.
       * @returns FirebaseAuthError or Error instance.
       */
      mapJwtErrorToAuthError(error) {
        const verifyJwtTokenDocsMessage = ` See ${this.tokenInfo.url} for details on how to retrieve ${this.shortNameArticle} ${this.tokenInfo.shortName}.`;
        if (error.code === jwt_1.JwtErrorCode.TOKEN_EXPIRED) {
          const errorMessage = `${this.tokenInfo.jwtName} has expired. Get a fresh ${this.tokenInfo.shortName} from your client app and try again (auth/${this.tokenInfo.expiredErrorCode.code}).` + verifyJwtTokenDocsMessage;
          return new error_1.FirebaseAuthError(this.tokenInfo.expiredErrorCode, errorMessage);
        } else if (error.code === jwt_1.JwtErrorCode.INVALID_SIGNATURE) {
          const errorMessage = `${this.tokenInfo.jwtName} has invalid signature.` + verifyJwtTokenDocsMessage;
          return new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_ARGUMENT, errorMessage);
        } else if (error.code === jwt_1.JwtErrorCode.NO_MATCHING_KID) {
          const errorMessage = `${this.tokenInfo.jwtName} has "kid" claim which does not correspond to a known public key. Most likely the ${this.tokenInfo.shortName} is expired, so get a fresh token from your client app and try again.`;
          return new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_ARGUMENT, errorMessage);
        }
        return new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_ARGUMENT, error.message);
      }
    };
    exports.FirebaseTokenVerifier = FirebaseTokenVerifier;
    function createIdTokenVerifier(app) {
      return new FirebaseTokenVerifier(CLIENT_CERT_URL, "https://securetoken.google.com/", exports.ID_TOKEN_INFO, app);
    }
    exports.createIdTokenVerifier = createIdTokenVerifier;
    function createAuthBlockingTokenVerifier(app) {
      return new FirebaseTokenVerifier(CLIENT_CERT_URL, "https://securetoken.google.com/", exports.AUTH_BLOCKING_TOKEN_INFO, app);
    }
    exports.createAuthBlockingTokenVerifier = createAuthBlockingTokenVerifier;
    function createSessionCookieVerifier(app) {
      return new FirebaseTokenVerifier(SESSION_COOKIE_CERT_URL, "https://session.firebase.google.com/", exports.SESSION_COOKIE_INFO, app);
    }
    exports.createSessionCookieVerifier = createSessionCookieVerifier;
  }
});

// ../../app/node_modules/firebase-admin/lib/auth/user-record.js
var require_user_record = __commonJS({
  "../../app/node_modules/firebase-admin/lib/auth/user-record.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.UserRecord = exports.UserInfo = exports.UserMetadata = exports.MultiFactorSettings = exports.TotpMultiFactorInfo = exports.TotpInfo = exports.PhoneMultiFactorInfo = exports.MultiFactorInfo = void 0;
    var deep_copy_1 = require_deep_copy();
    var validator_1 = require_validator();
    var utils = require_utils();
    var error_1 = require_error();
    var B64_REDACTED = Buffer.from("REDACTED").toString("base64");
    function parseDate2(time) {
      try {
        const date = new Date(parseInt(time, 10));
        if (!isNaN(date.getTime())) {
          return date.toUTCString();
        }
      } catch (e) {
      }
      return null;
    }
    var MultiFactorId;
    (function(MultiFactorId2) {
      MultiFactorId2["Phone"] = "phone";
      MultiFactorId2["Totp"] = "totp";
    })(MultiFactorId || (MultiFactorId = {}));
    var MultiFactorInfo = class {
      /**
       * Initializes the MultiFactorInfo associated subclass using the server side.
       * If no MultiFactorInfo is associated with the response, null is returned.
       *
       * @param response - The server side response.
       * @internal
       */
      static initMultiFactorInfo(response) {
        let multiFactorInfo = null;
        try {
          if (response.phoneInfo !== void 0) {
            multiFactorInfo = new PhoneMultiFactorInfo(response);
          } else if (response.totpInfo !== void 0) {
            multiFactorInfo = new TotpMultiFactorInfo(response);
          } else {
          }
        } catch (e) {
        }
        return multiFactorInfo;
      }
      /**
       * Initializes the MultiFactorInfo object using the server side response.
       *
       * @param response - The server side response.
       * @constructor
       * @internal
       */
      constructor(response) {
        this.initFromServerResponse(response);
      }
      /**
       * Returns a JSON-serializable representation of this object.
       *
       * @returns A JSON-serializable representation of this object.
       */
      toJSON() {
        return {
          uid: this.uid,
          displayName: this.displayName,
          factorId: this.factorId,
          enrollmentTime: this.enrollmentTime
        };
      }
      /**
       * Initializes the MultiFactorInfo object using the provided server response.
       *
       * @param response - The server side response.
       */
      initFromServerResponse(response) {
        const factorId = response && this.getFactorId(response);
        if (!factorId || !response || !response.mfaEnrollmentId) {
          throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INTERNAL_ERROR, "INTERNAL ASSERT FAILED: Invalid multi-factor info response");
        }
        utils.addReadonlyGetter(this, "uid", response.mfaEnrollmentId);
        utils.addReadonlyGetter(this, "factorId", factorId);
        utils.addReadonlyGetter(this, "displayName", response.displayName);
        if (response.enrolledAt) {
          utils.addReadonlyGetter(this, "enrollmentTime", new Date(response.enrolledAt).toUTCString());
        } else {
          utils.addReadonlyGetter(this, "enrollmentTime", null);
        }
      }
    };
    exports.MultiFactorInfo = MultiFactorInfo;
    var PhoneMultiFactorInfo = class extends MultiFactorInfo {
      /**
       * Initializes the PhoneMultiFactorInfo object using the server side response.
       *
       * @param response - The server side response.
       * @constructor
       * @internal
       */
      constructor(response) {
        super(response);
        utils.addReadonlyGetter(this, "phoneNumber", response.phoneInfo);
      }
      /**
       * {@inheritdoc MultiFactorInfo.toJSON}
       */
      toJSON() {
        return Object.assign(super.toJSON(), {
          phoneNumber: this.phoneNumber
        });
      }
      /**
       * Returns the factor ID based on the response provided.
       *
       * @param response - The server side response.
       * @returns The multi-factor ID associated with the provided response. If the response is
       *     not associated with any known multi-factor ID, null is returned.
       *
       * @internal
       */
      getFactorId(response) {
        return response && response.phoneInfo ? MultiFactorId.Phone : null;
      }
    };
    exports.PhoneMultiFactorInfo = PhoneMultiFactorInfo;
    var TotpInfo = class {
    };
    exports.TotpInfo = TotpInfo;
    var TotpMultiFactorInfo = class extends MultiFactorInfo {
      /**
       * Initializes the `TotpMultiFactorInfo` object using the server side response.
       *
       * @param response - The server side response.
       * @constructor
       * @internal
       */
      constructor(response) {
        super(response);
        utils.addReadonlyGetter(this, "totpInfo", response.totpInfo);
      }
      /**
       * {@inheritdoc MultiFactorInfo.toJSON}
       */
      toJSON() {
        return Object.assign(super.toJSON(), {
          totpInfo: this.totpInfo
        });
      }
      /**
       * Returns the factor ID based on the response provided.
       *
       * @param response - The server side response.
       * @returns The multi-factor ID associated with the provided response. If the response is
       *     not associated with any known multi-factor ID, `null` is returned.
       *
       * @internal
       */
      getFactorId(response) {
        return response && response.totpInfo ? MultiFactorId.Totp : null;
      }
    };
    exports.TotpMultiFactorInfo = TotpMultiFactorInfo;
    var MultiFactorSettings = class {
      /**
       * Initializes the `MultiFactor` object using the server side or JWT format response.
       *
       * @param response - The server side response.
       * @constructor
       * @internal
       */
      constructor(response) {
        const parsedEnrolledFactors = [];
        if (!(0, validator_1.isNonNullObject)(response)) {
          throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INTERNAL_ERROR, "INTERNAL ASSERT FAILED: Invalid multi-factor response");
        } else if (response.mfaInfo) {
          response.mfaInfo.forEach((factorResponse) => {
            const multiFactorInfo = MultiFactorInfo.initMultiFactorInfo(factorResponse);
            if (multiFactorInfo) {
              parsedEnrolledFactors.push(multiFactorInfo);
            }
          });
        }
        utils.addReadonlyGetter(this, "enrolledFactors", Object.freeze(parsedEnrolledFactors));
      }
      /**
       * Returns a JSON-serializable representation of this multi-factor object.
       *
       * @returns A JSON-serializable representation of this multi-factor object.
       */
      toJSON() {
        return {
          enrolledFactors: this.enrolledFactors.map((info) => info.toJSON())
        };
      }
    };
    exports.MultiFactorSettings = MultiFactorSettings;
    var UserMetadata = class {
      /**
       * @param response - The server side response returned from the `getAccountInfo`
       *     endpoint.
       * @constructor
       * @internal
       */
      constructor(response) {
        utils.addReadonlyGetter(this, "creationTime", parseDate2(response.createdAt));
        utils.addReadonlyGetter(this, "lastSignInTime", parseDate2(response.lastLoginAt));
        const lastRefreshAt = response.lastRefreshAt ? new Date(response.lastRefreshAt).toUTCString() : null;
        utils.addReadonlyGetter(this, "lastRefreshTime", lastRefreshAt);
      }
      /**
       * Returns a JSON-serializable representation of this object.
       *
       * @returns A JSON-serializable representation of this object.
       */
      toJSON() {
        return {
          lastSignInTime: this.lastSignInTime,
          creationTime: this.creationTime,
          lastRefreshTime: this.lastRefreshTime
        };
      }
    };
    exports.UserMetadata = UserMetadata;
    var UserInfo = class {
      /**
       * @param response - The server side response returned from the `getAccountInfo`
       *     endpoint.
       * @constructor
       * @internal
       */
      constructor(response) {
        if (!response.rawId || !response.providerId) {
          throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INTERNAL_ERROR, "INTERNAL ASSERT FAILED: Invalid user info response");
        }
        utils.addReadonlyGetter(this, "uid", response.rawId);
        utils.addReadonlyGetter(this, "displayName", response.displayName);
        utils.addReadonlyGetter(this, "email", response.email);
        utils.addReadonlyGetter(this, "photoURL", response.photoUrl);
        utils.addReadonlyGetter(this, "providerId", response.providerId);
        utils.addReadonlyGetter(this, "phoneNumber", response.phoneNumber);
      }
      /**
       * Returns a JSON-serializable representation of this object.
       *
       * @returns A JSON-serializable representation of this object.
       */
      toJSON() {
        return {
          uid: this.uid,
          displayName: this.displayName,
          email: this.email,
          photoURL: this.photoURL,
          providerId: this.providerId,
          phoneNumber: this.phoneNumber
        };
      }
    };
    exports.UserInfo = UserInfo;
    var UserRecord = class {
      /**
       * @param response - The server side response returned from the getAccountInfo
       *     endpoint.
       * @constructor
       * @internal
       */
      constructor(response) {
        if (!response.localId) {
          throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INTERNAL_ERROR, "INTERNAL ASSERT FAILED: Invalid user response");
        }
        utils.addReadonlyGetter(this, "uid", response.localId);
        utils.addReadonlyGetter(this, "email", response.email);
        utils.addReadonlyGetter(this, "emailVerified", !!response.emailVerified);
        utils.addReadonlyGetter(this, "displayName", response.displayName);
        utils.addReadonlyGetter(this, "photoURL", response.photoUrl);
        utils.addReadonlyGetter(this, "phoneNumber", response.phoneNumber);
        utils.addReadonlyGetter(this, "disabled", response.disabled || false);
        utils.addReadonlyGetter(this, "metadata", new UserMetadata(response));
        const providerData = [];
        for (const entry of response.providerUserInfo || []) {
          providerData.push(new UserInfo(entry));
        }
        utils.addReadonlyGetter(this, "providerData", providerData);
        if (response.passwordHash === B64_REDACTED) {
          utils.addReadonlyGetter(this, "passwordHash", void 0);
        } else {
          utils.addReadonlyGetter(this, "passwordHash", response.passwordHash);
        }
        utils.addReadonlyGetter(this, "passwordSalt", response.salt);
        if (response.customAttributes) {
          utils.addReadonlyGetter(this, "customClaims", JSON.parse(response.customAttributes));
        }
        let validAfterTime = null;
        if (typeof response.validSince !== "undefined") {
          validAfterTime = parseDate2(parseInt(response.validSince, 10) * 1e3);
        }
        utils.addReadonlyGetter(this, "tokensValidAfterTime", validAfterTime || void 0);
        utils.addReadonlyGetter(this, "tenantId", response.tenantId);
        const multiFactor = new MultiFactorSettings(response);
        if (multiFactor.enrolledFactors.length > 0) {
          utils.addReadonlyGetter(this, "multiFactor", multiFactor);
        }
      }
      /**
       * Returns a JSON-serializable representation of this object.
       *
       * @returns A JSON-serializable representation of this object.
       */
      toJSON() {
        const json2 = {
          uid: this.uid,
          email: this.email,
          emailVerified: this.emailVerified,
          displayName: this.displayName,
          photoURL: this.photoURL,
          phoneNumber: this.phoneNumber,
          disabled: this.disabled,
          // Convert metadata to json.
          metadata: this.metadata.toJSON(),
          passwordHash: this.passwordHash,
          passwordSalt: this.passwordSalt,
          customClaims: (0, deep_copy_1.deepCopy)(this.customClaims),
          tokensValidAfterTime: this.tokensValidAfterTime,
          tenantId: this.tenantId
        };
        if (this.multiFactor) {
          json2.multiFactor = this.multiFactor.toJSON();
        }
        json2.providerData = [];
        for (const entry of this.providerData) {
          json2.providerData.push(entry.toJSON());
        }
        return json2;
      }
    };
    exports.UserRecord = UserRecord;
  }
});

// ../../app/node_modules/firebase-admin/lib/auth/base-auth.js
var require_base_auth = __commonJS({
  "../../app/node_modules/firebase-admin/lib/auth/base-auth.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.BaseAuth = exports.createFirebaseTokenGenerator = void 0;
    var error_1 = require_error();
    var deep_copy_1 = require_deep_copy();
    var validator = require_validator();
    var auth_api_request_1 = require_auth_api_request();
    var token_generator_1 = require_token_generator2();
    var token_verifier_1 = require_token_verifier2();
    var auth_config_1 = require_auth_config();
    var user_record_1 = require_user_record();
    var identifier_1 = require_identifier();
    var crypto_signer_1 = require_crypto_signer();
    function createFirebaseTokenGenerator(app, tenantId) {
      try {
        const signer = (0, auth_api_request_1.useEmulator)() ? new token_generator_1.EmulatedSigner() : (0, crypto_signer_1.cryptoSignerFromApp)(app);
        return new token_generator_1.FirebaseTokenGenerator(signer, tenantId);
      } catch (err) {
        throw (0, token_generator_1.handleCryptoSignerError)(err);
      }
    }
    exports.createFirebaseTokenGenerator = createFirebaseTokenGenerator;
    var BaseAuth = class {
      /**
       * The BaseAuth class constructor.
       *
       * @param app - The FirebaseApp to associate with this Auth instance.
       * @param authRequestHandler - The RPC request handler for this instance.
       * @param tokenGenerator - Optional token generator. If not specified, a
       *     (non-tenant-aware) instance will be created. Use this paramter to
       *     specify a tenant-aware tokenGenerator.
       * @constructor
       * @internal
       */
      constructor(app, authRequestHandler, tokenGenerator) {
        this.authRequestHandler = authRequestHandler;
        if (tokenGenerator) {
          this.tokenGenerator = tokenGenerator;
        } else {
          this.tokenGenerator = createFirebaseTokenGenerator(app);
        }
        this.sessionCookieVerifier = (0, token_verifier_1.createSessionCookieVerifier)(app);
        this.idTokenVerifier = (0, token_verifier_1.createIdTokenVerifier)(app);
        this.authBlockingTokenVerifier = (0, token_verifier_1.createAuthBlockingTokenVerifier)(app);
      }
      /**
       * Creates a new Firebase custom token (JWT) that can be sent back to a client
       * device to use to sign in with the client SDKs' `signInWithCustomToken()`
       * methods. (Tenant-aware instances will also embed the tenant ID in the
       * token.)
       *
       * See {@link https://firebase.google.com/docs/auth/admin/create-custom-tokens | Create Custom Tokens}
       * for code samples and detailed documentation.
       *
       * @param uid - The `uid` to use as the custom token's subject.
       * @param developerClaims - Optional additional claims to include
       *   in the custom token's payload.
       *
       * @returns A promise fulfilled with a custom token for the
       *   provided `uid` and payload.
       */
      createCustomToken(uid, developerClaims) {
        return this.tokenGenerator.createCustomToken(uid, developerClaims);
      }
      /**
       * Verifies a Firebase ID token (JWT). If the token is valid, the promise is
       * fulfilled with the token's decoded claims; otherwise, the promise is
       * rejected.
       *
       * If `checkRevoked` is set to true, first verifies whether the corresponding
       * user is disabled. If yes, an `auth/user-disabled` error is thrown. If no,
       * verifies if the session corresponding to the ID token was revoked. If the
       * corresponding user's session was invalidated, an `auth/id-token-revoked`
       * error is thrown. If not specified the check is not applied.
       *
       * See {@link https://firebase.google.com/docs/auth/admin/verify-id-tokens | Verify ID Tokens}
       * for code samples and detailed documentation.
       *
       * @param idToken - The ID token to verify.
       * @param checkRevoked - Whether to check if the ID token was revoked.
       *   This requires an extra request to the Firebase Auth backend to check
       *   the `tokensValidAfterTime` time for the corresponding user.
       *   When not specified, this additional check is not applied.
       *
       * @returns A promise fulfilled with the
       *   token's decoded claims if the ID token is valid; otherwise, a rejected
       *   promise.
       */
      verifyIdToken(idToken, checkRevoked = false) {
        const isEmulator = (0, auth_api_request_1.useEmulator)();
        return this.idTokenVerifier.verifyJWT(idToken, isEmulator).then((decodedIdToken) => {
          if (checkRevoked || isEmulator) {
            return this.verifyDecodedJWTNotRevokedOrDisabled(decodedIdToken, error_1.AuthClientErrorCode.ID_TOKEN_REVOKED);
          }
          return decodedIdToken;
        });
      }
      /**
       * Gets the user data for the user corresponding to a given `uid`.
       *
       * See {@link https://firebase.google.com/docs/auth/admin/manage-users#retrieve_user_data | Retrieve user data}
       * for code samples and detailed documentation.
       *
       * @param uid - The `uid` corresponding to the user whose data to fetch.
       *
       * @returns A promise fulfilled with the user
       *   data corresponding to the provided `uid`.
       */
      getUser(uid) {
        return this.authRequestHandler.getAccountInfoByUid(uid).then((response) => {
          return new user_record_1.UserRecord(response.users[0]);
        });
      }
      /**
       * Gets the user data for the user corresponding to a given email.
       *
       * See {@link https://firebase.google.com/docs/auth/admin/manage-users#retrieve_user_data | Retrieve user data}
       * for code samples and detailed documentation.
       *
       * @param email - The email corresponding to the user whose data to
       *   fetch.
       *
       * @returns A promise fulfilled with the user
       *   data corresponding to the provided email.
       */
      getUserByEmail(email) {
        return this.authRequestHandler.getAccountInfoByEmail(email).then((response) => {
          return new user_record_1.UserRecord(response.users[0]);
        });
      }
      /**
       * Gets the user data for the user corresponding to a given phone number. The
       * phone number has to conform to the E.164 specification.
       *
       * See {@link https://firebase.google.com/docs/auth/admin/manage-users#retrieve_user_data | Retrieve user data}
       * for code samples and detailed documentation.
       *
       * @param phoneNumber - The phone number corresponding to the user whose
       *   data to fetch.
       *
       * @returns A promise fulfilled with the user
       *   data corresponding to the provided phone number.
       */
      getUserByPhoneNumber(phoneNumber) {
        return this.authRequestHandler.getAccountInfoByPhoneNumber(phoneNumber).then((response) => {
          return new user_record_1.UserRecord(response.users[0]);
        });
      }
      /**
       * Gets the user data for the user corresponding to a given provider id.
       *
       * See {@link https://firebase.google.com/docs/auth/admin/manage-users#retrieve_user_data | Retrieve user data}
       * for code samples and detailed documentation.
       *
       * @param providerId - The provider ID, for example, "google.com" for the
       *   Google provider.
       * @param uid - The user identifier for the given provider.
       *
       * @returns A promise fulfilled with the user data corresponding to the
       *   given provider id.
       */
      getUserByProviderUid(providerId, uid) {
        if (providerId === "phone") {
          return this.getUserByPhoneNumber(uid);
        } else if (providerId === "email") {
          return this.getUserByEmail(uid);
        }
        return this.authRequestHandler.getAccountInfoByFederatedUid(providerId, uid).then((response) => {
          return new user_record_1.UserRecord(response.users[0]);
        });
      }
      /**
       * Gets the user data corresponding to the specified identifiers.
       *
       * There are no ordering guarantees; in particular, the nth entry in the result list is not
       * guaranteed to correspond to the nth entry in the input parameters list.
       *
       * Only a maximum of 100 identifiers may be supplied. If more than 100 identifiers are supplied,
       * this method throws a FirebaseAuthError.
       *
       * @param identifiers - The identifiers used to indicate which user records should be returned.
       *     Must not have more than 100 entries.
       * @returns A promise that resolves to the corresponding user records.
       * @throws FirebaseAuthError If any of the identifiers are invalid or if more than 100
       *     identifiers are specified.
       */
      getUsers(identifiers) {
        if (!validator.isArray(identifiers)) {
          throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_ARGUMENT, "`identifiers` parameter must be an array");
        }
        return this.authRequestHandler.getAccountInfoByIdentifiers(identifiers).then((response) => {
          const isUserFound = ((id, userRecords) => {
            return !!userRecords.find((userRecord) => {
              if ((0, identifier_1.isUidIdentifier)(id)) {
                return id.uid === userRecord.uid;
              } else if ((0, identifier_1.isEmailIdentifier)(id)) {
                return id.email === userRecord.email;
              } else if ((0, identifier_1.isPhoneIdentifier)(id)) {
                return id.phoneNumber === userRecord.phoneNumber;
              } else if ((0, identifier_1.isProviderIdentifier)(id)) {
                const matchingUserInfo = userRecord.providerData.find((userInfo) => {
                  return id.providerId === userInfo.providerId;
                });
                return !!matchingUserInfo && id.providerUid === matchingUserInfo.uid;
              } else {
                throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INTERNAL_ERROR, "Unhandled identifier type");
              }
            });
          });
          const users = response.users ? response.users.map((user) => new user_record_1.UserRecord(user)) : [];
          const notFound = identifiers.filter((id) => !isUserFound(id, users));
          return { users, notFound };
        });
      }
      /**
       * Retrieves a list of users (single batch only) with a size of `maxResults`
       * starting from the offset as specified by `pageToken`. This is used to
       * retrieve all the users of a specified project in batches.
       *
       * See {@link https://firebase.google.com/docs/auth/admin/manage-users#list_all_users | List all users}
       * for code samples and detailed documentation.
       *
       * @param maxResults - The page size, 1000 if undefined. This is also
       *   the maximum allowed limit.
       * @param pageToken - The next page token. If not specified, returns
       *   users starting without any offset.
       * @returns A promise that resolves with
       *   the current batch of downloaded users and the next page token.
       */
      listUsers(maxResults, pageToken) {
        return this.authRequestHandler.downloadAccount(maxResults, pageToken).then((response) => {
          const users = [];
          response.users.forEach((userResponse) => {
            users.push(new user_record_1.UserRecord(userResponse));
          });
          const result = {
            users,
            pageToken: response.nextPageToken
          };
          if (typeof result.pageToken === "undefined") {
            delete result.pageToken;
          }
          return result;
        });
      }
      /**
       * Creates a new user.
       *
       * See {@link https://firebase.google.com/docs/auth/admin/manage-users#create_a_user | Create a user}
       * for code samples and detailed documentation.
       *
       * @param properties - The properties to set on the
       *   new user record to be created.
       *
       * @returns A promise fulfilled with the user
       *   data corresponding to the newly created user.
       */
      createUser(properties) {
        return this.authRequestHandler.createNewAccount(properties).then((uid) => {
          return this.getUser(uid);
        }).catch((error) => {
          if (error.code === "auth/user-not-found") {
            throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INTERNAL_ERROR, "Unable to create the user record provided.");
          }
          throw error;
        });
      }
      /**
       * Deletes an existing user.
       *
       * See {@link https://firebase.google.com/docs/auth/admin/manage-users#delete_a_user | Delete a user}
       * for code samples and detailed documentation.
       *
       * @param uid - The `uid` corresponding to the user to delete.
       *
       * @returns An empty promise fulfilled once the user has been
       *   deleted.
       */
      deleteUser(uid) {
        return this.authRequestHandler.deleteAccount(uid).then(() => {
        });
      }
      /**
       * Deletes the users specified by the given uids.
       *
       * Deleting a non-existing user won't generate an error (i.e. this method
       * is idempotent.) Non-existing users are considered to be successfully
       * deleted, and are therefore counted in the
       * `DeleteUsersResult.successCount` value.
       *
       * Only a maximum of 1000 identifiers may be supplied. If more than 1000
       * identifiers are supplied, this method throws a FirebaseAuthError.
       *
       * This API is currently rate limited at the server to 1 QPS. If you exceed
       * this, you may get a quota exceeded error. Therefore, if you want to
       * delete more than 1000 users, you may need to add a delay to ensure you
       * don't go over this limit.
       *
       * @param uids - The `uids` corresponding to the users to delete.
       *
       * @returns A Promise that resolves to the total number of successful/failed
       *     deletions, as well as the array of errors that corresponds to the
       *     failed deletions.
       */
      deleteUsers(uids) {
        if (!validator.isArray(uids)) {
          throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_ARGUMENT, "`uids` parameter must be an array");
        }
        return this.authRequestHandler.deleteAccounts(
          uids,
          /*force=*/
          true
        ).then((batchDeleteAccountsResponse) => {
          const result = {
            failureCount: 0,
            successCount: uids.length,
            errors: []
          };
          if (!validator.isNonEmptyArray(batchDeleteAccountsResponse.errors)) {
            return result;
          }
          result.failureCount = batchDeleteAccountsResponse.errors.length;
          result.successCount = uids.length - batchDeleteAccountsResponse.errors.length;
          result.errors = batchDeleteAccountsResponse.errors.map((batchDeleteErrorInfo) => {
            if (batchDeleteErrorInfo.index === void 0) {
              throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INTERNAL_ERROR, "Corrupt BatchDeleteAccountsResponse detected");
            }
            const errMsgToError = (msg) => {
              const code = msg && msg.startsWith("NOT_DISABLED") ? error_1.AuthClientErrorCode.USER_NOT_DISABLED : error_1.AuthClientErrorCode.INTERNAL_ERROR;
              return new error_1.FirebaseAuthError(code, batchDeleteErrorInfo.message);
            };
            return {
              index: batchDeleteErrorInfo.index,
              error: errMsgToError(batchDeleteErrorInfo.message)
            };
          });
          return result;
        });
      }
      /**
       * Updates an existing user.
       *
       * See {@link https://firebase.google.com/docs/auth/admin/manage-users#update_a_user | Update a user}
       * for code samples and detailed documentation.
       *
       * @param uid - The `uid` corresponding to the user to update.
       * @param properties - The properties to update on
       *   the provided user.
       *
       * @returns A promise fulfilled with the
       *   updated user data.
       */
      updateUser(uid, properties) {
        properties = (0, deep_copy_1.deepCopy)(properties);
        if (properties?.providerToLink) {
          if (properties.providerToLink.providerId === "email") {
            if (typeof properties.email !== "undefined") {
              throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_ARGUMENT, "Both UpdateRequest.email and UpdateRequest.providerToLink.providerId='email' were set. To link to the email/password provider, only specify the UpdateRequest.email field.");
            }
            properties.email = properties.providerToLink.uid;
            delete properties.providerToLink;
          } else if (properties.providerToLink.providerId === "phone") {
            if (typeof properties.phoneNumber !== "undefined") {
              throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_ARGUMENT, "Both UpdateRequest.phoneNumber and UpdateRequest.providerToLink.providerId='phone' were set. To link to a phone provider, only specify the UpdateRequest.phoneNumber field.");
            }
            properties.phoneNumber = properties.providerToLink.uid;
            delete properties.providerToLink;
          }
        }
        if (properties?.providersToUnlink) {
          if (properties.providersToUnlink.indexOf("phone") !== -1) {
            if (properties.phoneNumber === null) {
              throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_ARGUMENT, "Both UpdateRequest.phoneNumber=null and UpdateRequest.providersToUnlink=['phone'] were set. To unlink from a phone provider, only specify the UpdateRequest.phoneNumber=null field.");
            }
          }
        }
        return this.authRequestHandler.updateExistingAccount(uid, properties).then((existingUid) => {
          return this.getUser(existingUid);
        });
      }
      /**
       * Sets additional developer claims on an existing user identified by the
       * provided `uid`, typically used to define user roles and levels of
       * access. These claims should propagate to all devices where the user is
       * already signed in (after token expiration or when token refresh is forced)
       * and the next time the user signs in. If a reserved OIDC claim name
       * is used (sub, iat, iss, etc), an error is thrown. They are set on the
       * authenticated user's ID token JWT.
       *
       * See {@link https://firebase.google.com/docs/auth/admin/custom-claims |
       * Defining user roles and access levels}
       * for code samples and detailed documentation.
       *
       * @param uid - The `uid` of the user to edit.
       * @param customUserClaims - The developer claims to set. If null is
       *   passed, existing custom claims are deleted. Passing a custom claims payload
       *   larger than 1000 bytes will throw an error. Custom claims are added to the
       *   user's ID token which is transmitted on every authenticated request.
       *   For profile non-access related user attributes, use database or other
       *   separate storage systems.
       * @returns A promise that resolves when the operation completes
       *   successfully.
       */
      setCustomUserClaims(uid, customUserClaims) {
        return this.authRequestHandler.setCustomUserClaims(uid, customUserClaims).then(() => {
        });
      }
      /**
       * Revokes all refresh tokens for an existing user.
       *
       * This API will update the user's {@link UserRecord.tokensValidAfterTime} to
       * the current UTC. It is important that the server on which this is called has
       * its clock set correctly and synchronized.
       *
       * While this will revoke all sessions for a specified user and disable any
       * new ID tokens for existing sessions from getting minted, existing ID tokens
       * may remain active until their natural expiration (one hour). To verify that
       * ID tokens are revoked, use {@link BaseAuth.verifyIdToken}
       * where `checkRevoked` is set to true.
       *
       * @param uid - The `uid` corresponding to the user whose refresh tokens
       *   are to be revoked.
       *
       * @returns An empty promise fulfilled once the user's refresh
       *   tokens have been revoked.
       */
      revokeRefreshTokens(uid) {
        return this.authRequestHandler.revokeRefreshTokens(uid).then(() => {
        });
      }
      /**
       * Imports the provided list of users into Firebase Auth.
       * A maximum of 1000 users are allowed to be imported one at a time.
       * When importing users with passwords,
       * {@link UserImportOptions} are required to be
       * specified.
       * This operation is optimized for bulk imports and will ignore checks on `uid`,
       * `email` and other identifier uniqueness which could result in duplications.
       *
       * @param users - The list of user records to import to Firebase Auth.
       * @param options - The user import options, required when the users provided include
       *   password credentials.
       * @returns A promise that resolves when
       *   the operation completes with the result of the import. This includes the
       *   number of successful imports, the number of failed imports and their
       *   corresponding errors.
      */
      importUsers(users, options) {
        return this.authRequestHandler.uploadAccount(users, options);
      }
      /**
       * Creates a new Firebase session cookie with the specified options. The created
       * JWT string can be set as a server-side session cookie with a custom cookie
       * policy, and be used for session management. The session cookie JWT will have
       * the same payload claims as the provided ID token.
       *
       * See {@link https://firebase.google.com/docs/auth/admin/manage-cookies | Manage Session Cookies}
       * for code samples and detailed documentation.
       *
       * @param idToken - The Firebase ID token to exchange for a session
       *   cookie.
       * @param sessionCookieOptions - The session
       *   cookie options which includes custom session duration.
       *
       * @returns A promise that resolves on success with the
       *   created session cookie.
       */
      createSessionCookie(idToken, sessionCookieOptions) {
        if (!validator.isNonNullObject(sessionCookieOptions) || !validator.isNumber(sessionCookieOptions.expiresIn)) {
          return Promise.reject(new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_SESSION_COOKIE_DURATION));
        }
        return this.authRequestHandler.createSessionCookie(idToken, sessionCookieOptions.expiresIn);
      }
      /**
       * Verifies a Firebase session cookie. Returns a Promise with the cookie claims.
       * Rejects the promise if the cookie could not be verified.
       *
       * If `checkRevoked` is set to true, first verifies whether the corresponding
       * user is disabled: If yes, an `auth/user-disabled` error is thrown. If no,
       * verifies if the session corresponding to the session cookie was revoked.
       * If the corresponding user's session was invalidated, an
       * `auth/session-cookie-revoked` error is thrown. If not specified the check
       * is not performed.
       *
       * See {@link https://firebase.google.com/docs/auth/admin/manage-cookies#verify_session_cookie_and_check_permissions |
       * Verify Session Cookies}
       * for code samples and detailed documentation
       *
       * @param sessionCookie - The session cookie to verify.
       * @param checkForRevocation -  Whether to check if the session cookie was
       *   revoked. This requires an extra request to the Firebase Auth backend to
       *   check the `tokensValidAfterTime` time for the corresponding user.
       *   When not specified, this additional check is not performed.
       *
       * @returns A promise fulfilled with the
       *   session cookie's decoded claims if the session cookie is valid; otherwise,
       *   a rejected promise.
       */
      verifySessionCookie(sessionCookie, checkRevoked = false) {
        const isEmulator = (0, auth_api_request_1.useEmulator)();
        return this.sessionCookieVerifier.verifyJWT(sessionCookie, isEmulator).then((decodedIdToken) => {
          if (checkRevoked || isEmulator) {
            return this.verifyDecodedJWTNotRevokedOrDisabled(decodedIdToken, error_1.AuthClientErrorCode.SESSION_COOKIE_REVOKED);
          }
          return decodedIdToken;
        });
      }
      /**
       * Generates the out of band email action link to reset a user's password.
       * The link is generated for the user with the specified email address. The
       * optional  {@link ActionCodeSettings} object
       * defines whether the link is to be handled by a mobile app or browser and the
       * additional state information to be passed in the deep link, etc.
       *
       * @example
       * ```javascript
       * var actionCodeSettings = {
       *   url: 'https://www.example.com/?email=user@example.com',
       *   iOS: {
       *     bundleId: 'com.example.ios'
       *   },
       *   android: {
       *     packageName: 'com.example.android',
       *     installApp: true,
       *     minimumVersion: '12'
       *   },
       *   handleCodeInApp: true,
       *   dynamicLinkDomain: 'custom.page.link'
       * };
       * admin.auth()
       *     .generatePasswordResetLink('user@example.com', actionCodeSettings)
       *     .then(function(link) {
       *       // The link was successfully generated.
       *     })
       *     .catch(function(error) {
       *       // Some error occurred, you can inspect the code: error.code
       *     });
       * ```
       *
       * @param email - The email address of the user whose password is to be
       *   reset.
       * @param actionCodeSettings - The action
       *     code settings. If specified, the state/continue URL is set as the
       *     "continueUrl" parameter in the password reset link. The default password
       *     reset landing page will use this to display a link to go back to the app
       *     if it is installed.
       *     If the actionCodeSettings is not specified, no URL is appended to the
       *     action URL.
       *     The state URL provided must belong to a domain that is whitelisted by the
       *     developer in the console. Otherwise an error is thrown.
       *     Mobile app redirects are only applicable if the developer configures
       *     and accepts the Firebase Dynamic Links terms of service.
       *     The Android package name and iOS bundle ID are respected only if they
       *     are configured in the same Firebase Auth project.
       * @returns A promise that resolves with the generated link.
       */
      generatePasswordResetLink(email, actionCodeSettings) {
        return this.authRequestHandler.getEmailActionLink("PASSWORD_RESET", email, actionCodeSettings);
      }
      /**
       * Generates the out of band email action link to verify the user's ownership
       * of the specified email. The {@link ActionCodeSettings} object provided
       * as an argument to this method defines whether the link is to be handled by a
       * mobile app or browser along with additional state information to be passed in
       * the deep link, etc.
       *
       * @example
       * ```javascript
       * var actionCodeSettings = {
       *   url: 'https://www.example.com/cart?email=user@example.com&cartId=123',
       *   iOS: {
       *     bundleId: 'com.example.ios'
       *   },
       *   android: {
       *     packageName: 'com.example.android',
       *     installApp: true,
       *     minimumVersion: '12'
       *   },
       *   handleCodeInApp: true,
       *   dynamicLinkDomain: 'custom.page.link'
       * };
       * admin.auth()
       *     .generateEmailVerificationLink('user@example.com', actionCodeSettings)
       *     .then(function(link) {
       *       // The link was successfully generated.
       *     })
       *     .catch(function(error) {
       *       // Some error occurred, you can inspect the code: error.code
       *     });
       * ```
       *
       * @param email - The email account to verify.
       * @param actionCodeSettings - The action
       *     code settings. If specified, the state/continue URL is set as the
       *     "continueUrl" parameter in the email verification link. The default email
       *     verification landing page will use this to display a link to go back to
       *     the app if it is installed.
       *     If the actionCodeSettings is not specified, no URL is appended to the
       *     action URL.
       *     The state URL provided must belong to a domain that is whitelisted by the
       *     developer in the console. Otherwise an error is thrown.
       *     Mobile app redirects are only applicable if the developer configures
       *     and accepts the Firebase Dynamic Links terms of service.
       *     The Android package name and iOS bundle ID are respected only if they
       *     are configured in the same Firebase Auth project.
       * @returns A promise that resolves with the generated link.
       */
      generateEmailVerificationLink(email, actionCodeSettings) {
        return this.authRequestHandler.getEmailActionLink("VERIFY_EMAIL", email, actionCodeSettings);
      }
      /**
       * Generates an out-of-band email action link to verify the user's ownership
       * of the specified email. The {@link ActionCodeSettings} object provided
       * as an argument to this method defines whether the link is to be handled by a
       * mobile app or browser along with additional state information to be passed in
       * the deep link, etc.
       *
       * @param email - The current email account.
       * @param newEmail - The email address the account is being updated to.
       * @param actionCodeSettings - The action
       *     code settings. If specified, the state/continue URL is set as the
       *     "continueUrl" parameter in the email verification link. The default email
       *     verification landing page will use this to display a link to go back to
       *     the app if it is installed.
       *     If the actionCodeSettings is not specified, no URL is appended to the
       *     action URL.
       *     The state URL provided must belong to a domain that is authorized
       *     in the console, or an error will be thrown.
       *     Mobile app redirects are only applicable if the developer configures
       *     and accepts the Firebase Dynamic Links terms of service.
       *     The Android package name and iOS bundle ID are respected only if they
       *     are configured in the same Firebase Auth project.
       * @returns A promise that resolves with the generated link.
       */
      generateVerifyAndChangeEmailLink(email, newEmail, actionCodeSettings) {
        return this.authRequestHandler.getEmailActionLink("VERIFY_AND_CHANGE_EMAIL", email, actionCodeSettings, newEmail);
      }
      /**
       * Generates the out of band email action link to verify the user's ownership
       * of the specified email. The {@link ActionCodeSettings} object provided
       * as an argument to this method defines whether the link is to be handled by a
       * mobile app or browser along with additional state information to be passed in
       * the deep link, etc.
       *
       * @example
       * ```javascript
       * var actionCodeSettings = {
       *   url: 'https://www.example.com/cart?email=user@example.com&cartId=123',
       *   iOS: {
       *     bundleId: 'com.example.ios'
       *   },
       *   android: {
       *     packageName: 'com.example.android',
       *     installApp: true,
       *     minimumVersion: '12'
       *   },
       *   handleCodeInApp: true,
       *   dynamicLinkDomain: 'custom.page.link'
       * };
       * admin.auth()
       *     .generateEmailVerificationLink('user@example.com', actionCodeSettings)
       *     .then(function(link) {
       *       // The link was successfully generated.
       *     })
       *     .catch(function(error) {
       *       // Some error occurred, you can inspect the code: error.code
       *     });
       * ```
       *
       * @param email - The email account to verify.
       * @param actionCodeSettings - The action
       *     code settings. If specified, the state/continue URL is set as the
       *     "continueUrl" parameter in the email verification link. The default email
       *     verification landing page will use this to display a link to go back to
       *     the app if it is installed.
       *     If the actionCodeSettings is not specified, no URL is appended to the
       *     action URL.
       *     The state URL provided must belong to a domain that is whitelisted by the
       *     developer in the console. Otherwise an error is thrown.
       *     Mobile app redirects are only applicable if the developer configures
       *     and accepts the Firebase Dynamic Links terms of service.
       *     The Android package name and iOS bundle ID are respected only if they
       *     are configured in the same Firebase Auth project.
       * @returns A promise that resolves with the generated link.
       */
      generateSignInWithEmailLink(email, actionCodeSettings) {
        return this.authRequestHandler.getEmailActionLink("EMAIL_SIGNIN", email, actionCodeSettings);
      }
      /**
       * Returns the list of existing provider configurations matching the filter
       * provided. At most, 100 provider configs can be listed at a time.
       *
       * SAML and OIDC provider support requires Google Cloud's Identity Platform
       * (GCIP). To learn more about GCIP, including pricing and features,
       * see the {@link https://cloud.google.com/identity-platform | GCIP documentation}.
       *
       * @param options - The provider config filter to apply.
       * @returns A promise that resolves with the list of provider configs meeting the
       *   filter requirements.
       */
      listProviderConfigs(options) {
        const processResponse = (response, providerConfigs) => {
          const result = {
            providerConfigs
          };
          if (Object.prototype.hasOwnProperty.call(response, "nextPageToken")) {
            result.pageToken = response.nextPageToken;
          }
          return result;
        };
        if (options && options.type === "oidc") {
          return this.authRequestHandler.listOAuthIdpConfigs(options.maxResults, options.pageToken).then((response) => {
            const providerConfigs = [];
            response.oauthIdpConfigs.forEach((configResponse) => {
              providerConfigs.push(new auth_config_1.OIDCConfig(configResponse));
            });
            return processResponse(response, providerConfigs);
          });
        } else if (options && options.type === "saml") {
          return this.authRequestHandler.listInboundSamlConfigs(options.maxResults, options.pageToken).then((response) => {
            const providerConfigs = [];
            response.inboundSamlConfigs.forEach((configResponse) => {
              providerConfigs.push(new auth_config_1.SAMLConfig(configResponse));
            });
            return processResponse(response, providerConfigs);
          });
        }
        return Promise.reject(new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_ARGUMENT, '"AuthProviderConfigFilter.type" must be either "saml" or "oidc"'));
      }
      /**
       * Looks up an Auth provider configuration by the provided ID.
       * Returns a promise that resolves with the provider configuration
       * corresponding to the provider ID specified. If the specified ID does not
       * exist, an `auth/configuration-not-found` error is thrown.
       *
       * SAML and OIDC provider support requires Google Cloud's Identity Platform
       * (GCIP). To learn more about GCIP, including pricing and features,
       * see the {@link https://cloud.google.com/identity-platform | GCIP documentation}.
       *
       * @param providerId - The provider ID corresponding to the provider
       *     config to return.
       * @returns A promise that resolves
       *     with the configuration corresponding to the provided ID.
       */
      getProviderConfig(providerId) {
        if (auth_config_1.OIDCConfig.isProviderId(providerId)) {
          return this.authRequestHandler.getOAuthIdpConfig(providerId).then((response) => {
            return new auth_config_1.OIDCConfig(response);
          });
        } else if (auth_config_1.SAMLConfig.isProviderId(providerId)) {
          return this.authRequestHandler.getInboundSamlConfig(providerId).then((response) => {
            return new auth_config_1.SAMLConfig(response);
          });
        }
        return Promise.reject(new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_PROVIDER_ID));
      }
      /**
       * Deletes the provider configuration corresponding to the provider ID passed.
       * If the specified ID does not exist, an `auth/configuration-not-found` error
       * is thrown.
       *
       * SAML and OIDC provider support requires Google Cloud's Identity Platform
       * (GCIP). To learn more about GCIP, including pricing and features,
       * see the {@link https://cloud.google.com/identity-platform | GCIP documentation}.
       *
       * @param providerId - The provider ID corresponding to the provider
       *     config to delete.
       * @returns A promise that resolves on completion.
       */
      deleteProviderConfig(providerId) {
        if (auth_config_1.OIDCConfig.isProviderId(providerId)) {
          return this.authRequestHandler.deleteOAuthIdpConfig(providerId);
        } else if (auth_config_1.SAMLConfig.isProviderId(providerId)) {
          return this.authRequestHandler.deleteInboundSamlConfig(providerId);
        }
        return Promise.reject(new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_PROVIDER_ID));
      }
      /**
       * Returns a promise that resolves with the updated `AuthProviderConfig`
       * corresponding to the provider ID specified.
       * If the specified ID does not exist, an `auth/configuration-not-found` error
       * is thrown.
       *
       * SAML and OIDC provider support requires Google Cloud's Identity Platform
       * (GCIP). To learn more about GCIP, including pricing and features,
       * see the {@link https://cloud.google.com/identity-platform | GCIP documentation}.
       *
       * @param providerId - The provider ID corresponding to the provider
       *     config to update.
       * @param updatedConfig - The updated configuration.
       * @returns A promise that resolves with the updated provider configuration.
       */
      updateProviderConfig(providerId, updatedConfig) {
        if (!validator.isNonNullObject(updatedConfig)) {
          return Promise.reject(new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_CONFIG, 'Request is missing "UpdateAuthProviderRequest" configuration.'));
        }
        if (auth_config_1.OIDCConfig.isProviderId(providerId)) {
          return this.authRequestHandler.updateOAuthIdpConfig(providerId, updatedConfig).then((response) => {
            return new auth_config_1.OIDCConfig(response);
          });
        } else if (auth_config_1.SAMLConfig.isProviderId(providerId)) {
          return this.authRequestHandler.updateInboundSamlConfig(providerId, updatedConfig).then((response) => {
            return new auth_config_1.SAMLConfig(response);
          });
        }
        return Promise.reject(new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_PROVIDER_ID));
      }
      /**
       * Returns a promise that resolves with the newly created `AuthProviderConfig`
       * when the new provider configuration is created.
       *
       * SAML and OIDC provider support requires Google Cloud's Identity Platform
       * (GCIP). To learn more about GCIP, including pricing and features,
       * see the {@link https://cloud.google.com/identity-platform | GCIP documentation}.
       *
       * @param config - The provider configuration to create.
       * @returns A promise that resolves with the created provider configuration.
       */
      createProviderConfig(config) {
        if (!validator.isNonNullObject(config)) {
          return Promise.reject(new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_CONFIG, 'Request is missing "AuthProviderConfig" configuration.'));
        }
        if (auth_config_1.OIDCConfig.isProviderId(config.providerId)) {
          return this.authRequestHandler.createOAuthIdpConfig(config).then((response) => {
            return new auth_config_1.OIDCConfig(response);
          });
        } else if (auth_config_1.SAMLConfig.isProviderId(config.providerId)) {
          return this.authRequestHandler.createInboundSamlConfig(config).then((response) => {
            return new auth_config_1.SAMLConfig(response);
          });
        }
        return Promise.reject(new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_PROVIDER_ID));
      }
      /** @alpha */
      // eslint-disable-next-line @typescript-eslint/naming-convention
      _verifyAuthBlockingToken(token, audience) {
        const isEmulator = (0, auth_api_request_1.useEmulator)();
        return this.authBlockingTokenVerifier._verifyAuthBlockingToken(token, isEmulator, audience).then((decodedAuthBlockingToken) => {
          return decodedAuthBlockingToken;
        });
      }
      /**
       * Verifies the decoded Firebase issued JWT is not revoked or disabled. Returns a promise that
       * resolves with the decoded claims on success. Rejects the promise with revocation error if revoked
       * or user disabled.
       *
       * @param decodedIdToken - The JWT's decoded claims.
       * @param revocationErrorInfo - The revocation error info to throw on revocation
       *     detection.
       * @returns A promise that will be fulfilled after a successful verification.
       */
      verifyDecodedJWTNotRevokedOrDisabled(decodedIdToken, revocationErrorInfo) {
        return this.getUser(decodedIdToken.sub).then((user) => {
          if (user.disabled) {
            throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.USER_DISABLED, "The user record is disabled.");
          }
          if (user.tokensValidAfterTime) {
            const authTimeUtc = decodedIdToken.auth_time * 1e3;
            const validSinceUtc = new Date(user.tokensValidAfterTime).getTime();
            if (authTimeUtc < validSinceUtc) {
              throw new error_1.FirebaseAuthError(revocationErrorInfo);
            }
          }
          return decodedIdToken;
        });
      }
    };
    exports.BaseAuth = BaseAuth;
  }
});

// ../../app/node_modules/firebase-admin/lib/auth/tenant-manager.js
var require_tenant_manager = __commonJS({
  "../../app/node_modules/firebase-admin/lib/auth/tenant-manager.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.TenantManager = exports.TenantAwareAuth = void 0;
    var validator = require_validator();
    var utils = require_utils();
    var error_1 = require_error();
    var base_auth_1 = require_base_auth();
    var tenant_1 = require_tenant();
    var auth_api_request_1 = require_auth_api_request();
    var TenantAwareAuth = class extends base_auth_1.BaseAuth {
      /**
       * The TenantAwareAuth class constructor.
       *
       * @param app - The app that created this tenant.
       * @param tenantId - The corresponding tenant ID.
       * @constructor
       * @internal
       */
      constructor(app, tenantId) {
        super(app, new auth_api_request_1.TenantAwareAuthRequestHandler(app, tenantId), (0, base_auth_1.createFirebaseTokenGenerator)(app, tenantId));
        utils.addReadonlyGetter(this, "tenantId", tenantId);
      }
      /**
       * {@inheritdoc BaseAuth.verifyIdToken}
       */
      verifyIdToken(idToken, checkRevoked = false) {
        return super.verifyIdToken(idToken, checkRevoked).then((decodedClaims) => {
          if (decodedClaims.firebase.tenant !== this.tenantId) {
            throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.MISMATCHING_TENANT_ID);
          }
          return decodedClaims;
        });
      }
      /**
       * {@inheritdoc BaseAuth.createSessionCookie}
       */
      createSessionCookie(idToken, sessionCookieOptions) {
        if (!validator.isNonEmptyString(idToken)) {
          return Promise.reject(new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_ID_TOKEN));
        }
        if (!validator.isNonNullObject(sessionCookieOptions) || !validator.isNumber(sessionCookieOptions.expiresIn)) {
          return Promise.reject(new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_SESSION_COOKIE_DURATION));
        }
        return this.verifyIdToken(idToken).then(() => {
          return super.createSessionCookie(idToken, sessionCookieOptions);
        });
      }
      /**
       * {@inheritdoc BaseAuth.verifySessionCookie}
       */
      verifySessionCookie(sessionCookie, checkRevoked = false) {
        return super.verifySessionCookie(sessionCookie, checkRevoked).then((decodedClaims) => {
          if (decodedClaims.firebase.tenant !== this.tenantId) {
            throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.MISMATCHING_TENANT_ID);
          }
          return decodedClaims;
        });
      }
    };
    exports.TenantAwareAuth = TenantAwareAuth;
    var TenantManager = class {
      /**
       * Initializes a TenantManager instance for a specified FirebaseApp.
       *
       * @param app - The app for this TenantManager instance.
       *
       * @constructor
       * @internal
       */
      constructor(app) {
        this.app = app;
        this.authRequestHandler = new auth_api_request_1.AuthRequestHandler(app);
        this.tenantsMap = {};
      }
      /**
       * Returns a `TenantAwareAuth` instance bound to the given tenant ID.
       *
       * @param tenantId - The tenant ID whose `TenantAwareAuth` instance is to be returned.
       *
       * @returns The `TenantAwareAuth` instance corresponding to this tenant identifier.
       */
      authForTenant(tenantId) {
        if (!validator.isNonEmptyString(tenantId)) {
          throw new error_1.FirebaseAuthError(error_1.AuthClientErrorCode.INVALID_TENANT_ID);
        }
        if (typeof this.tenantsMap[tenantId] === "undefined") {
          this.tenantsMap[tenantId] = new TenantAwareAuth(this.app, tenantId);
        }
        return this.tenantsMap[tenantId];
      }
      /**
       * Gets the tenant configuration for the tenant corresponding to a given `tenantId`.
       *
       * @param tenantId - The tenant identifier corresponding to the tenant whose data to fetch.
       *
       * @returns A promise fulfilled with the tenant configuration to the provided `tenantId`.
       */
      getTenant(tenantId) {
        return this.authRequestHandler.getTenant(tenantId).then((response) => {
          return new tenant_1.Tenant(response);
        });
      }
      /**
       * Retrieves a list of tenants (single batch only) with a size of `maxResults`
       * starting from the offset as specified by `pageToken`. This is used to
       * retrieve all the tenants of a specified project in batches.
       *
       * @param maxResults - The page size, 1000 if undefined. This is also
       *   the maximum allowed limit.
       * @param pageToken - The next page token. If not specified, returns
       *   tenants starting without any offset.
       *
       * @returns A promise that resolves with
       *   a batch of downloaded tenants and the next page token.
       */
      listTenants(maxResults, pageToken) {
        return this.authRequestHandler.listTenants(maxResults, pageToken).then((response) => {
          const tenants = [];
          response.tenants.forEach((tenantResponse) => {
            tenants.push(new tenant_1.Tenant(tenantResponse));
          });
          const result = {
            tenants,
            pageToken: response.nextPageToken
          };
          if (typeof result.pageToken === "undefined") {
            delete result.pageToken;
          }
          return result;
        });
      }
      /**
       * Deletes an existing tenant.
       *
       * @param tenantId - The `tenantId` corresponding to the tenant to delete.
       *
       * @returns An empty promise fulfilled once the tenant has been deleted.
       */
      deleteTenant(tenantId) {
        return this.authRequestHandler.deleteTenant(tenantId);
      }
      /**
       * Creates a new tenant.
       * When creating new tenants, tenants that use separate billing and quota will require their
       * own project and must be defined as `full_service`.
       *
       * @param tenantOptions - The properties to set on the new tenant configuration to be created.
       *
       * @returns A promise fulfilled with the tenant configuration corresponding to the newly
       *   created tenant.
       */
      createTenant(tenantOptions) {
        return this.authRequestHandler.createTenant(tenantOptions).then((response) => {
          return new tenant_1.Tenant(response);
        });
      }
      /**
       * Updates an existing tenant configuration.
       *
       * @param tenantId - The `tenantId` corresponding to the tenant to delete.
       * @param tenantOptions - The properties to update on the provided tenant.
       *
       * @returns A promise fulfilled with the update tenant data.
       */
      updateTenant(tenantId, tenantOptions) {
        return this.authRequestHandler.updateTenant(tenantId, tenantOptions).then((response) => {
          return new tenant_1.Tenant(response);
        });
      }
    };
    exports.TenantManager = TenantManager;
  }
});

// ../../app/node_modules/firebase-admin/lib/auth/project-config-manager.js
var require_project_config_manager = __commonJS({
  "../../app/node_modules/firebase-admin/lib/auth/project-config-manager.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.ProjectConfigManager = void 0;
    var project_config_1 = require_project_config();
    var auth_api_request_1 = require_auth_api_request();
    var ProjectConfigManager = class {
      /**
       * Initializes a ProjectConfigManager instance for a specified FirebaseApp.
       *
       * @param app - The app for this ProjectConfigManager instance.
       *
       * @constructor
       * @internal
       */
      constructor(app) {
        this.authRequestHandler = new auth_api_request_1.AuthRequestHandler(app);
      }
      /**
       * Get the project configuration.
       *
       * @returns A promise fulfilled with the project configuration.
       */
      getProjectConfig() {
        return this.authRequestHandler.getProjectConfig().then((response) => {
          return new project_config_1.ProjectConfig(response);
        });
      }
      /**
       * Updates an existing project configuration.
       *
       * @param projectConfigOptions - The properties to update on the project.
       *
       * @returns A promise fulfilled with the updated project config.
       */
      updateProjectConfig(projectConfigOptions) {
        return this.authRequestHandler.updateProjectConfig(projectConfigOptions).then((response) => {
          return new project_config_1.ProjectConfig(response);
        });
      }
    };
    exports.ProjectConfigManager = ProjectConfigManager;
  }
});

// ../../app/node_modules/firebase-admin/lib/auth/auth.js
var require_auth = __commonJS({
  "../../app/node_modules/firebase-admin/lib/auth/auth.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.Auth = void 0;
    var auth_api_request_1 = require_auth_api_request();
    var tenant_manager_1 = require_tenant_manager();
    var base_auth_1 = require_base_auth();
    var project_config_manager_1 = require_project_config_manager();
    var Auth = class extends base_auth_1.BaseAuth {
      /**
       * @param app - The app for this Auth service.
       * @constructor
       * @internal
       */
      constructor(app) {
        super(app, new auth_api_request_1.AuthRequestHandler(app));
        this.app_ = app;
        this.tenantManager_ = new tenant_manager_1.TenantManager(app);
        this.projectConfigManager_ = new project_config_manager_1.ProjectConfigManager(app);
      }
      /**
       * Returns the app associated with this Auth instance.
       *
       * @returns The app associated with this Auth instance.
       */
      get app() {
        return this.app_;
      }
      /**
       * Returns the tenant manager instance associated with the current project.
       *
       * @returns The tenant manager instance associated with the current project.
       */
      tenantManager() {
        return this.tenantManager_;
      }
      /**
       * Returns the project config manager instance associated with the current project.
       *
       * @returns The project config manager instance associated with the current project.
       */
      projectConfigManager() {
        return this.projectConfigManager_;
      }
    };
    exports.Auth = Auth;
  }
});

// ../../app/node_modules/firebase-admin/lib/auth/index.js
var require_auth2 = __commonJS({
  "../../app/node_modules/firebase-admin/lib/auth/index.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.AuthClientErrorCode = exports.FirebaseAuthError = exports.UserRecord = exports.UserMetadata = exports.UserInfo = exports.PhoneMultiFactorInfo = exports.MultiFactorSettings = exports.MultiFactorInfo = exports.ProjectConfigManager = exports.ProjectConfig = exports.TenantManager = exports.TenantAwareAuth = exports.Tenant = exports.BaseAuth = exports.Auth = exports.getAuth = void 0;
    var index_1 = require_app();
    var auth_1 = require_auth();
    function getAuth2(app) {
      if (typeof app === "undefined") {
        app = (0, index_1.getApp)();
      }
      const firebaseApp = app;
      return firebaseApp.getOrInitService("auth", (app2) => new auth_1.Auth(app2));
    }
    exports.getAuth = getAuth2;
    var auth_2 = require_auth();
    Object.defineProperty(exports, "Auth", { enumerable: true, get: function() {
      return auth_2.Auth;
    } });
    var base_auth_1 = require_base_auth();
    Object.defineProperty(exports, "BaseAuth", { enumerable: true, get: function() {
      return base_auth_1.BaseAuth;
    } });
    var tenant_1 = require_tenant();
    Object.defineProperty(exports, "Tenant", { enumerable: true, get: function() {
      return tenant_1.Tenant;
    } });
    var tenant_manager_1 = require_tenant_manager();
    Object.defineProperty(exports, "TenantAwareAuth", { enumerable: true, get: function() {
      return tenant_manager_1.TenantAwareAuth;
    } });
    Object.defineProperty(exports, "TenantManager", { enumerable: true, get: function() {
      return tenant_manager_1.TenantManager;
    } });
    var project_config_1 = require_project_config();
    Object.defineProperty(exports, "ProjectConfig", { enumerable: true, get: function() {
      return project_config_1.ProjectConfig;
    } });
    var project_config_manager_1 = require_project_config_manager();
    Object.defineProperty(exports, "ProjectConfigManager", { enumerable: true, get: function() {
      return project_config_manager_1.ProjectConfigManager;
    } });
    var user_record_1 = require_user_record();
    Object.defineProperty(exports, "MultiFactorInfo", { enumerable: true, get: function() {
      return user_record_1.MultiFactorInfo;
    } });
    Object.defineProperty(exports, "MultiFactorSettings", { enumerable: true, get: function() {
      return user_record_1.MultiFactorSettings;
    } });
    Object.defineProperty(exports, "PhoneMultiFactorInfo", { enumerable: true, get: function() {
      return user_record_1.PhoneMultiFactorInfo;
    } });
    Object.defineProperty(exports, "UserInfo", { enumerable: true, get: function() {
      return user_record_1.UserInfo;
    } });
    Object.defineProperty(exports, "UserMetadata", { enumerable: true, get: function() {
      return user_record_1.UserMetadata;
    } });
    Object.defineProperty(exports, "UserRecord", { enumerable: true, get: function() {
      return user_record_1.UserRecord;
    } });
    var error_1 = require_error();
    Object.defineProperty(exports, "FirebaseAuthError", { enumerable: true, get: function() {
      return error_1.FirebaseAuthError;
    } });
    Object.defineProperty(exports, "AuthClientErrorCode", { enumerable: true, get: function() {
      return error_1.AuthClientErrorCode;
    } });
  }
});

// read-course-page.mts
var import_app = __toESM(require_app(), 1);
var import_app_check = __toESM(require_app_check2(), 1);
var import_auth = __toESM(require_auth2(), 1);

// coursePageExtraction.ts
var COURSE_SYLLABUS_MARKERS = /\b(module|lesson|week|unit|chapter|part \d|topic|session|assignment|lab \d|course outline|syllabus)\b/i;
function extractJsonLdCourses(html) {
  const courses = [];
  const scriptRe = /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let match;
  while ((match = scriptRe.exec(html)) !== null) {
    try {
      const parsed = JSON.parse(match[1].trim());
      const items = Array.isArray(parsed) ? parsed : parsed && typeof parsed === "object" && "@graph" in parsed ? parsed["@graph"] : [parsed];
      for (const item of items) {
        if (item && typeof item === "object") {
          const obj = item;
          const type = obj["@type"];
          const types = Array.isArray(type) ? type : [type];
          if (types.some((t) => typeof t === "string" && /course/i.test(t))) {
            courses.push(obj);
          }
        }
      }
    } catch {
    }
  }
  return courses;
}
function jsonLdText(value) {
  if (typeof value === "string") return value.trim() || null;
  if (value && typeof value === "object") {
    const obj = value;
    if (typeof obj["name"] === "string") return obj["name"].trim() || null;
    if (typeof obj["@value"] === "string") return obj["@value"].trim() || null;
  }
  return null;
}
function extractMetaContent(html, property) {
  const re = new RegExp(
    `<meta[^>]*(?:property|name)=["']${property}["'][^>]*content=["']([^"']*)["']`,
    "i"
  );
  const alt = new RegExp(
    `<meta[^>]*content=["']([^"']*)["'][^>]*(?:property|name)=["']${property}["']`,
    "i"
  );
  const m = html.match(re) ?? html.match(alt);
  return m ? decodeHtmlEntities(m[1].trim()) || null : null;
}
function decodeHtmlEntities(text) {
  return text.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&nbsp;/g, " ");
}
function extractTitle(html) {
  const og = extractMetaContent(html, "og:title");
  if (og) return og;
  const m = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  if (m) {
    const raw = decodeHtmlEntities(m[1].trim());
    return raw.split(/\s+[|–-]\s+/)[0].trim() || null;
  }
  return null;
}
function extractHeadings(html) {
  const headings = [];
  const re = /<h[1-3][^>]*>([\s\S]*?)<\/h[1-3]>/gi;
  let match;
  while ((match = re.exec(html)) !== null) {
    const text = decodeHtmlEntities(match[1].replace(/<[^>]*>/g, "").trim());
    if (text && text.length > 2 && text.length < 200 && !headings.includes(text)) {
      headings.push(text);
    }
  }
  return headings.slice(0, 40);
}
function extractLanguage(html) {
  const m = html.match(/<html[^>]*lang=["']([a-zA-Z-]+)["']/i);
  return m ? m[1] : null;
}
function extractPageContent(html) {
  const jsonLdCourses = extractJsonLdCourses(html);
  const primary = jsonLdCourses[0];
  let title = extractMetaContent(html, "og:title") ?? extractTitle(html);
  let description = extractMetaContent(html, "og:description") ?? extractMetaContent(html, "description");
  let language = extractLanguage(html);
  let provider = null;
  if (primary) {
    const ldTitle = jsonLdText(primary["name"]);
    const ldDescription = jsonLdText(primary["description"]);
    if (ldTitle) title = ldTitle;
    if (ldDescription) description = ldDescription;
    const ldProvider = jsonLdText(primary["provider"]);
    if (ldProvider) provider = ldProvider;
    const inLanguage = primary["inLanguage"];
    if (!language && typeof inLanguage === "string") language = inLanguage;
  }
  return {
    title,
    description,
    provider,
    hasStructuredData: Boolean(primary),
    headings: extractHeadings(html),
    language
  };
}

// githubCourseAdapter.ts
async function fetchRepoInfo(owner, repo, fetchFn = fetch) {
  const data = await fetchViaGitHubRest(
    `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`,
    fetchFn
  );
  return {
    name: data.name ?? null,
    description: data.description ?? null,
    defaultBranch: data.default_branch || "main",
    license: data.license?.spdx_id ?? null
  };
}
async function fetchRepoReadme(owner, repo, fetchFn = fetch) {
  return fetchViaGitHubRestRaw(
    `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/readme`,
    fetchFn
  );
}
async function fetchGitHubCourseMetadata(repoUrl, owner, repo, fetchFn = fetch) {
  const meta = emptyUnifiedMetadata(`https://github.com/${owner}/${repo}`);
  const info = await fetchRepoInfo(owner, repo, fetchFn);
  const readme = await fetchRepoReadme(owner, repo, fetchFn);
  if (info.name) {
    meta.title = { value: info.name.replace(/[-_]/g, " ").trim(), provenance: "confirmed_api" };
  }
  if (info.description) {
    meta.description = { value: info.description.slice(0, 500), provenance: "confirmed_api" };
  }
  if (info.license && info.license !== "NOASSERTION") {
  }
  meta.modules = { value: extractReadmeModules(readme), provenance: readme ? "confirmed_api" : "unverified" };
  meta.lessons = { value: extractReadmeLessons(readme), provenance: readme ? "confirmed_api" : "unverified" };
  meta.retrievalMethod = "official_api";
  meta.retrievalMechanism = "official_api";
  meta.retrievedAt = (/* @__PURE__ */ new Date()).toISOString();
  meta.sourceProvider = "GitHub";
  meta.permissions = {
    officialApiAuthorisation: "granted",
    metadataStorage: "unverified",
    aiProcessing: "unverified",
    distribution: "unverified"
  };
  meta.dataUsePermission = meta.modules.value.length > 0 ? "confirmed_api" : "unverified";
  meta.aiProcessingPermitted = false;
  return meta;
}
function extractReadmeModules(readme) {
  const out = [];
  for (const raw of readme.split(/\r?\n/)) {
    const m = raw.match(/^##\s+(?!#+)(.{3,120})$/);
    if (!m) continue;
    const text = m[1].replace(/[#*`]/g, "").trim();
    if (!text || /^what'?s new|installation|contributing|license|acknowledg|table of contents|visual preview|table of content/i.test(text)) continue;
    if (/^[\u{1F000}-\u{1FAFF}\u{2190}-\u{27BF}\u{FE0F}\u{200D}]/u.test(text)) continue;
    out.push(text);
    if (out.length >= 20) break;
  }
  return out;
}
function extractReadmeLessons(readme) {
  const out = [];
  for (const raw of readme.split(/\r?\n/)) {
    if (!/^\s*[-*+]\s+/.test(raw)) continue;
    const text = raw.replace(/^\s*[-*+]\s+/, "").replace(/\[([^\]]+)\]\([^)]*\)/g, "$1").replace(/[*`_]/g, "").trim();
    if (text.length < 6 || text.length > 150) continue;
    if (/^!?\[|shields\.io|badge/i.test(text)) continue;
    if (/^[\u{1F000}-\u{1FAFF}\u{2190}-\u{27BF}\u{FE0F}\u{200D}]/u.test(text)) continue;
    if (/\b(breakdown|update|new section)\b.*\b(august|july|june|202[0-9])\b/i.test(text)) continue;
    out.push(text);
    if (out.length >= 40) break;
  }
  return out;
}
async function ghRequest(path, accept, fetchFn) {
  const response = await fetchFn(`https://api.github.com${path}`, {
    headers: {
      Accept: accept,
      "User-Agent": "LearnFlowCourseReader/1.0"
    },
    signal: AbortSignal.timeout(1e4)
  });
  return response;
}
async function fetchViaGitHubRest(path, fetchFn = fetch) {
  const res = await ghRequest(path, "application/vnd.github+json", fetchFn);
  if (res.status === 404) throw new Error("GITHUB_NOT_FOUND");
  if (!res.ok) throw new Error(`GITHUB_API_${res.status}`);
  return await res.json();
}
async function fetchViaGitHubRestRaw(path, fetchFn = fetch) {
  const res = await ghRequest(path, "application/vnd.github.raw", fetchFn);
  if (!res.ok) throw new Error(`GITHUB_API_${res.status}`);
  return res.text();
}

// providerConnectors.ts
function emptyUnifiedMetadata(url) {
  return {
    title: { value: null, provenance: "unverified" },
    description: { value: null, provenance: "unverified" },
    instructors: { value: [], provenance: "unverified" },
    institution: { value: null, provenance: "unverified" },
    language: { value: null, provenance: "unverified" },
    durationMinutes: { value: null, provenance: "unverified" },
    learningObjectives: { value: [], provenance: "unverified" },
    modules: { value: [], provenance: "unverified" },
    lessons: { value: [], provenance: "unverified" },
    sourceUrl: url,
    sourceProvider: null,
    retrievalMethod: "none",
    retrievalMechanism: "none",
    retrievedAt: null,
    aiProcessingPermitted: false,
    dataUsePermission: "unverified",
    permissions: {
      officialApiAuthorisation: "unverified",
      metadataStorage: "unverified",
      aiProcessing: "unverified",
      distribution: "unverified"
    }
  };
}
function findAdapter(hostname) {
  const host = hostname.toLowerCase();
  for (const adapter of PROVIDER_ADAPTERS) {
    if (adapter.domains.some((d) => host === d || host.endsWith(`.${d}`))) {
      return adapter;
    }
  }
  return null;
}
function adapterFor(hostname) {
  return findAdapter(hostname) ?? GENERIC_ADAPTER;
}
var LEARN_API_BASE = "https://learn.microsoft.com/api/v1";
var LEARN_API_VERSION = "2023-11-01-preview";
var LEARN_TOKEN_SCOPE = "https://learn.microsoft.com/.default";
var LEARN_TOKEN_URL = "https://login.microsoftonline.com";
var learnTokenCache = null;
function serverEnv(name) {
  const proc = globalThis.process;
  return proc?.env?.[name];
}
async function getLearnAccessToken() {
  const tenantId = serverEnv("MSLEARN_TENANT_ID");
  const clientId = serverEnv("MSLEARN_CLIENT_ID");
  const clientSecret = serverEnv("MSLEARN_CLIENT_SECRET");
  if (!tenantId || !clientId || !clientSecret) {
    throw new Error("MSLEARN_CREDENTIALS_MISSING");
  }
  if (learnTokenCache && Date.now() < learnTokenCache.expiresAt - 6e4) {
    return learnTokenCache.token;
  }
  const response = await fetch(`${LEARN_TOKEN_URL}/${tenantId}/oauth2/v2.0/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "client_credentials",
      client_id: clientId,
      client_secret: clientSecret,
      scope: LEARN_TOKEN_SCOPE
    })
  });
  if (!response.ok) {
    throw new Error("MSLEARN_AUTH_FAILED");
  }
  const data = await response.json();
  learnTokenCache = {
    token: data.access_token,
    expiresAt: Date.now() + data.expires_in * 1e3
  };
  return data.access_token;
}
async function learnApiGet(path) {
  const token = await getLearnAccessToken();
  const response = await fetch(
    `${LEARN_API_BASE}${path}?api-version=${LEARN_API_VERSION}&locale=en-us`,
    { headers: { Accept: "application/json", Authorization: `Bearer ${token}` } }
  );
  if (response.status === 401 || response.status === 403) {
    throw new Error("MSLEARN_AUTH_FAILED");
  }
  if (!response.ok) {
    throw new Error(`MSLEARN_API_HTTP_${response.status}`);
  }
  return await response.json();
}
async function fetchMicrosoftLearn(url, courseId) {
  if (!courseId) throw new Error("MSLEARN_NOT_FOUND");
  const path = url.pathname.toLowerCase();
  const isUnit = path.includes("/units/");
  const isPath = path.includes("/learning-paths/") || path.includes("/paths/");
  let endpoint = isUnit ? "units" : isPath ? "learning-paths" : "modules";
  let resourceId = courseId;
  const direct = await learnApiGet(`/${endpoint}/${resourceId}`).catch(() => null);
  let item = direct;
  if (!item) {
    const resolvedId = await resolveLearnUid(endpoint, courseId);
    if (!resolvedId) throw new Error("MSLEARN_NOT_FOUND");
    resourceId = resolvedId;
    item = await learnApiGet(`/${endpoint}/${resourceId}`);
  }
  if (!item) throw new Error("MSLEARN_NOT_FOUND");
  const itemUrl = typeof item["url"] === "string" ? item["url"] : url.toString();
  const meta = emptyUnifiedMetadata(itemUrl);
  const api = "confirmed_api";
  meta.title = { value: item["title"] ?? null, provenance: api };
  meta.description = { value: item["summary"] ?? null, provenance: api };
  meta.institution = { value: "Microsoft", provenance: api };
  meta.sourceProvider = "Microsoft Learn";
  meta.durationMinutes = {
    value: item["duration_in_minutes"] ?? null,
    provenance: api
  };
  meta.language = { value: item["locale"] ?? null, provenance: api };
  const unitIds = item["units"] ?? [];
  if (unitIds.length > 0 && !isUnit) {
    const lessons = [];
    for (const unitId of unitIds.slice(0, 20)) {
      try {
        const unit = await learnApiGet(`/units/${unitId}`);
        const t = unit["title"] ?? null;
        if (t) lessons.push(t);
      } catch {
      }
    }
    meta.lessons = { value: lessons, provenance: lessons.length ? api : "unverified" };
  }
  if (isPath) {
    const moduleIds = item["modules"] ?? [];
    const moduleTitles = [];
    for (const moduleId of moduleIds.slice(0, 20)) {
      try {
        const m = await learnApiGet(`/modules/${moduleId}`);
        const t = m["title"] ?? null;
        if (t) moduleTitles.push(t);
      } catch {
      }
    }
    meta.modules = {
      value: moduleTitles,
      provenance: moduleTitles.length ? api : "unverified"
    };
  }
  meta.retrievalMethod = "official_api";
  meta.retrievedAt = (/* @__PURE__ */ new Date()).toISOString();
  meta.aiProcessingPermitted = false;
  meta.dataUsePermission = "confirmed_api";
  meta.permissions = {
    officialApiAuthorisation: "granted",
    metadataStorage: "granted",
    aiProcessing: "unverified",
    // needs explicit authorisation review
    distribution: "restricted"
    // ToU 3(b)(14)
  };
  return meta;
}
var learnSlugCache = /* @__PURE__ */ new Map();
var LEARN_SLUG_TTL = 10 * 60 * 1e3;
async function resolveLearnUid(endpoint, slug) {
  const cached = learnSlugCache.get(slug);
  if (cached && Date.now() - cached.at < LEARN_SLUG_TTL) return cached.uid;
  const token = await getLearnAccessToken();
  const response = await fetch(
    `${LEARN_API_BASE}/${endpoint}?api-version=${LEARN_API_VERSION}&locale=en-us&maxpagesize=100`,
    { headers: { Accept: "application/json", Authorization: `Bearer ${token}` } }
  );
  if (!response.ok) return null;
  const page = await response.json();
  const items = page.value ?? [];
  const match = items.find(
    (i) => (i.url ?? "").endsWith(`/${slug}`) || (i.uid ?? "").endsWith(`.${slug}`)
  );
  if (match?.uid) {
    learnSlugCache.set(slug, { uid: match.uid, at: Date.now() });
    return match.uid;
  }
  return null;
}
var MICROSOFT_LEARN_ADAPTER = {
  id: "microsoft_learn",
  label: "Microsoft Learn",
  domains: ["learn.microsoft.com"],
  parseCourseId: (url) => url.pathname.match(/\/(?:modules|units|courses|paths|learning-paths)\/([a-z0-9-]+)/i)?.[1] ?? null,
  capabilities: {
    officialApi: "official_api_available",
    publicPageReader: "public_page_reader_allowed"
  },
  apiDocsUrl: "https://learn.microsoft.com/en-us/training/support/integrations-learn-platform-api-catalog",
  apiRequirements: "Microsoft Entra ID app registration with app-only access; scope https://learn.microsoft.com/.default. Netlify env vars: MSLEARN_TENANT_ID, MSLEARN_CLIENT_ID, MSLEARN_CLIENT_SECRET.",
  availableFields: [
    "title",
    "summary/description",
    "duration_in_minutes",
    "locale",
    "levels",
    "roles",
    "units (verified unit titles)",
    "url"
  ],
  dataUseRestrictions: "Catalogue metadata retrieved via the official Learn Platform API. The API provides metadata and links, not full lesson content. Content remains \xA9 Microsoft; only metadata is stored.",
  fetchViaApi: fetchMicrosoftLearn
};
var COURSERA_API_BASE = "https://api.coursera.org/api";
async function fetchCoursera(_url, courseId) {
  const fields = "courseId,name,description,photoUrl,partnerIds,instructorIds,primaryLanguages,plannedCourseHours,durationString";
  const response = await fetch(
    `${COURSERA_API_BASE}/courses.v1?q=slug&slug=${encodeURIComponent(courseId)}&fields=${fields}`,
    { headers: { Accept: "application/json" } }
  );
  if (!response.ok) {
    throw new Error(`COURSERA_API_HTTP_${response.status}`);
  }
  const data = await response.json();
  const course = data.elements?.[0];
  if (!course) throw new Error("COURSERA_NOT_FOUND");
  const meta = emptyUnifiedMetadata(`https://www.coursera.org/learn/${courseId}`);
  const api = "unverified";
  meta.title = { value: course.name ?? null, provenance: api };
  meta.description = { value: course.description ?? null, provenance: api };
  meta.language = {
    value: course.primaryLanguages?.[0] ?? null,
    provenance: api
  };
  const hours = course.plannedCourseHours ? Number(course.plannedCourseHours) : null;
  meta.durationMinutes = {
    value: hours !== null && !Number.isNaN(hours) ? hours * 60 : null,
    provenance: api
  };
  meta.sourceProvider = "Coursera";
  meta.retrievalMethod = "public_catalog_endpoint";
  meta.retrievedAt = (/* @__PURE__ */ new Date()).toISOString();
  meta.aiProcessingPermitted = false;
  meta.dataUsePermission = "unverified";
  meta.permissions = {
    officialApiAuthorisation: "unverified",
    metadataStorage: "unverified",
    aiProcessing: "restricted",
    // ToS: no TDM without written consent
    distribution: "unverified"
  };
  if (course.partnerIds?.[0]) {
    try {
      const p = await fetch(
        `${COURSERA_API_BASE}/partners.v1?id=${course.partnerIds[0]}&fields=name`,
        { headers: { Accept: "application/json" } }
      );
      const pd = await p.json();
      meta.institution = { value: pd.elements?.[0]?.name ?? null, provenance: api };
    } catch {
    }
  }
  const instructorNames = [];
  for (const instructorId of (course.instructorIds ?? []).slice(0, 5)) {
    try {
      const r = await fetch(
        `${COURSERA_API_BASE}/instructors.v1?id=${instructorId}&fields=name`,
        { headers: { Accept: "application/json" } }
      );
      const d = await r.json();
      const n = d.elements?.[0]?.name;
      if (n) instructorNames.push(n);
    } catch {
    }
  }
  meta.instructors = {
    value: instructorNames,
    provenance: instructorNames.length ? api : "unverified"
  };
  return meta;
}
var COURSERA_ADAPTER = {
  id: "coursera",
  label: "Coursera",
  domains: ["coursera.org"],
  parseCourseId: (url) => url.pathname.match(/^\/learn\/([a-z0-9-]+)/i)?.[1] ?? null,
  capabilities: {
    // Catalog endpoints respond publicly, but they are NOT documented as an
    // authorised Developer Program API; data use needs the agreement.
    officialApi: "approval_required",
    // OWNER DECISION (2026-12-03, Kai): automated retrieval explicitly
    // permitted via Firecrawl despite documented provider terms — this
    // reverses the earlier approval_required gate on the owner's
    // instruction. AI-processing/storage gates elsewhere are unchanged.
    publicPageReader: "public_page_reader_allowed"
  },
  apiDocsUrl: "https://dev.coursera.com/",
  apiRequirements: "The Catalog API (api.coursera.org) responds publicly. Formal data-use authorisation \u2014 including AI processing and redistribution \u2014 requires enrolment in the Coursera Developer Program (building.coursera.org/developer-program/agreement) and acceptance of its terms. Coursera Business/Campus/Government APIs are organisation-scoped and do NOT grant marketplace catalogue rights.",
  availableFields: [
    "courseId",
    "name (title)",
    "description",
    "slug",
    "partnerIds",
    "instructorIds",
    "primaryLanguages",
    "plannedCourseHours",
    "durationString",
    "courseType"
  ],
  dataUseRestrictions: "Coursera Terms of Use (effective 1 January 2026) prohibit scraping and text/data mining without prior written consent. Catalog API metadata retrieval is available; downstream AI structuring is gated until the Developer Program Agreement is accepted by the product owner.",
  fetchViaApi: fetchCoursera
};
var GITHUB_ADAPTER = {
  id: "github",
  label: "GitHub",
  domains: ["github.com"],
  parseCourseId: (url) => {
    const m = url.pathname.match(/^\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)\/?$/);
    return m ? `${m[1]}/${m[2]}` : null;
  },
  capabilities: {
    // Public REST API (api.github.com) is the authorised route — no token
    // needed for public repos. README/tree structure extraction only.
    officialApi: "official_api_available",
    publicPageReader: "page_reader_requires_review"
  },
  apiDocsUrl: "https://docs.github.com/rest",
  apiRequirements: "GitHub's public REST API serves public repository metadata and content without authentication. LearnFlow reads the README and repo listing only \u2014 bounded, no recursive crawl.",
  availableFields: ["name", "description", "default branch", "license", "README headings", "README list items"],
  dataUseRestrictions: "Public repository content via the official API. Private repos require auth (not supported). LearnFlow stores only the extracted outline and the repo URL.",
  fetchViaApi: (url, courseId) => {
    const [owner, repo] = courseId.split("/");
    if (!owner || !repo) return Promise.reject(new Error("GITHUB_NOT_FOUND"));
    return fetchGitHubCourseMetadata(url.toString(), owner, repo);
  }
};
var FUTURELEARN_ADAPTER = {
  id: "futurelearn",
  label: "FutureLearn",
  domains: ["futurelearn.com"],
  parseCourseId: (url) => url.pathname.match(/^\/courses\/([a-z0-9-]+)/i)?.[1] ?? null,
  capabilities: {
    officialApi: "approval_required",
    // OWNER DECISION (2026-12-03, Kai): automated retrieval explicitly
    // permitted via Firecrawl despite documented provider terms — this
    // reverses the earlier approval_required gate on the owner's
    // instruction. AI-processing/storage gates elsewhere are unchanged.
    publicPageReader: "public_page_reader_allowed"
  },
  apiDocsUrl: null,
  apiRequirements: "FutureLearn does not publish a public catalogue API for third parties. OWNER DECISION (2026-12-03): automated page retrieval via Firecrawl is permitted by the product owner; earlier restriction lifted.",
  availableFields: null,
  dataUseRestrictions: "FutureLearn terms restrict automated access. Manual workflows remain fully available."
};
var UDEMY_ADAPTER = {
  id: "udemy",
  label: "Udemy",
  domains: ["udemy.com"],
  parseCourseId: (url) => url.pathname.match(/^\/course\/([a-z0-9-]+)/i)?.[1] ?? null,
  capabilities: {
    // Affiliate API v2 is DISCONTINUED (marked since 1 January 2025 on
    // udemy.com/developers/affiliate/ — page now 403s). No verified
    // operational marketplace API route exists for third parties today.
    officialApi: "approval_required",
    // OWNER DECISION (2026-12-03, Kai): automated retrieval explicitly
    // permitted via Firecrawl despite documented provider terms — this
    // reverses the earlier approval_required gate on the owner's
    // instruction. AI-processing/storage gates elsewhere are unchanged.
    publicPageReader: "public_page_reader_allowed"
  },
  apiDocsUrl: "https://www.udemy.com/developers/affiliate/",
  apiRequirements: "The legacy Affiliate API v2 is discontinued (since 1 January 2025). Udemy Business APIs cover only an organisation's own account content and do NOT grant consumer-marketplace catalogue access. An operational, authorised marketplace route must be verified through Udemy's partner programme before any automatic import.",
  availableFields: null,
  dataUseRestrictions: "Udemy Terms of Use (updated 31 July 2026) prohibit scraping and automated access outside permitted API functionality. Until an operational authorised route is verified, consumer marketplace import stays user-assisted."
};
var EDX_ADAPTER = {
  id: "edx",
  label: "edX",
  domains: ["edx.org"],
  parseCourseId: (url) => url.pathname.match(/^\/course\/([a-z0-9-]+)/i)?.[1] ?? null,
  capabilities: {
    officialApi: "approval_required",
    // OWNER DECISION (2026-12-03, Kai): automated retrieval explicitly
    // permitted via Firecrawl despite documented provider terms — this
    // reverses the earlier approval_required gate on the owner's
    // instruction. AI-processing/storage gates elsewhere are unchanged.
    publicPageReader: "public_page_reader_allowed"
  },
  apiDocsUrl: "https://docs.edx.org/",
  apiRequirements: "edX catalogue/discovery APIs require partner credentials (HTTP 403 observed without them). Public page reading remains permitted.",
  availableFields: ["title", "description", "partner/institution", "levels", "subjects"],
  dataUseRestrictions: "Catalogue API usage requires edX partner credentials; metadata use is governed by the partner agreement. Public page metadata is treated as permitted-public-metadata."
};
var OPENEDX_ADAPTER = {
  id: "openedx",
  label: "Open edX installation",
  domains: ["openedx.org"],
  parseCourseId: (url) => url.pathname.match(/\/courses\/([^/]+)/i)?.[1] ?? null,
  capabilities: {
    officialApi: "credentials_required",
    publicPageReader: "page_reader_requires_review"
  },
  apiDocsUrl: "https://edx.readthedocs.io/projects/edx-platform-api/",
  apiRequirements: "Open edX is self-hostable: each installation (on its own domain \u2014 this adapter only matches openedx.org itself) defines its own authentication and terms. Supporting an additional installation requires explicitly configuring that domain and reviewing its access terms. Enrolment-gated content is never accessed.",
  availableFields: ["course structure", "blocks", "discussion topics"],
  dataUseRestrictions: "Per installation; requires per-domain review."
};
var GENERIC_ADAPTER = {
  id: "unknown",
  label: "Unrecognised site",
  domains: [],
  parseCourseId: () => null,
  capabilities: {
    officialApi: "unsupported",
    // Unknown is NOT "verified permitted": page reading proceeds but the
    // result is labelled unverified and never presented as an authorised
    // integration.
    publicPageReader: "page_reader_requires_review"
  },
  apiDocsUrl: null,
  apiRequirements: null,
  availableFields: null,
  dataUseRestrictions: "This provider has not been reviewed. Public accessibility is not authorisation: retrieved metadata is marked unverified and AI structuring of it requires the user to confirm they are authorised to process the content. The link can always be saved and the course entered manually."
};
var PROVIDER_ADAPTERS = [
  MICROSOFT_LEARN_ADAPTER,
  COURSERA_ADAPTER,
  GITHUB_ADAPTER,
  FUTURELEARN_ADAPTER,
  UDEMY_ADAPTER,
  EDX_ADAPTER,
  OPENEDX_ADAPTER
];

// scraperAdapters.ts
function env(name) {
  return process.env[name];
}
function extractMarkdownOutline(markdown) {
  let title = null;
  let description = null;
  const modules = [];
  const lessons = [];
  for (const rawLine of markdown.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    const h1 = line.match(/^#\s+(.+)$/);
    if (h1 && !title) {
      title = h1[1].replace(/[*_`]/g, "").trim();
      continue;
    }
    if (title && !description && !line.startsWith("#") && !line.startsWith("-") && !line.startsWith("*")) {
      description = line.replace(/\[([^\]]+)\]\([^)]+\)/g, "$1").slice(0, 500);
      continue;
    }
    const h2 = line.match(/^#{2,3}\s+(.+)$/);
    if (h2) {
      const text = h2[1].replace(/[*_`]/g, "").trim();
      if (COURSE_SYLLABUS_MARKERS.test(text) || modules.length < 20) {
        modules.push(text);
      }
      continue;
    }
    const bullet = line.match(/^(?:[-*+]|\d+\.)\s+(.+)$/);
    if (bullet && lessons.length < 60) {
      const text = bullet[1].replace(/\[([^\]]+)\]\([^)]+\)/g, "$1").replace(/[*_`]/g, "").trim();
      if (text.length >= 3 && text.length <= 160) {
        lessons.push(text);
      }
    }
  }
  return { title, description, modules, lessons };
}
function firecrawlResultProcessable(result) {
  if (!result.ok) return false;
  if (result.title || result.description) return true;
  if ((result.markdown?.length ?? 0) >= 200) return true;
  if ((result.html?.length ?? 0) >= 200) return true;
  if ((result.modules?.length ?? 0) > 0 || (result.lessons?.length ?? 0) > 0) return true;
  if ((result.headings?.length ?? 0) > 0) return true;
  return false;
}
function parseRetryAfter(value) {
  if (!value) return null;
  const raw = value.trim();
  if (/^\d+$/.test(raw)) return { ms: Number(raw) * 1e3, raw };
  const asDate = Date.parse(raw);
  if (!Number.isNaN(asDate)) {
    const ms = asDate - Date.now();
    return { ms: Math.max(0, ms), raw };
  }
  return null;
}
function classifyFailure(status, bodyCode, targetUrl, retryAfter, message) {
  let kind;
  let transient = false;
  if (status === 429) {
    kind = bodyCode && /concurr/i.test(bodyCode) ? "concurrency" : "rate_limited";
    transient = true;
  } else if (status === 402) {
    kind = "payment_required";
  } else if (status === 401 || status === 403) {
    kind = "auth_failed";
  } else if (status !== null && status >= 500) {
    kind = "server_error";
    transient = true;
  } else if (status !== null) {
    kind = "invalid_response";
  } else {
    kind = "network_error";
    transient = true;
  }
  return {
    kind,
    httpStatus: status,
    code: bodyCode,
    message,
    retryAfterMs: retryAfter?.ms ?? null,
    retryAfterRaw: retryAfter?.raw ?? null,
    requestId: null,
    targetUrl,
    transient
  };
}
var firecrawlUsage = {
  invocations: 0,
  successes: 0,
  failures: 0,
  retries: 0,
  documentsReturned: 0,
  estimatedCredits: 0
};
var lastProviderReportedCredits = null;
function firecrawlUsageSnapshot() {
  return {
    ...firecrawlUsage,
    creditsReportedByProvider: lastProviderReportedCredits,
    scope: "per_function_instance"
  };
}
var schedulerState = {
  timestamps: [],
  inFlight: 0,
  maxRpm: Number(env("FIRECRAWL_MAX_RPM")) || 10,
  maxConcurrency: Number(env("FIRECRAWL_MAX_CONCURRENCY")) || 2,
  /** 5E.2 P2: serialized reservation queue. Concurrent callers used to poll
   *  and wake together, bursting past the RPM limit. Now exactly ONE waiter
   *  holds the reservation ticket at a time: it rechecks capacity after its
   *  wait, reserves (timestamps.push), and hands the ticket on. */
  chain: Promise.resolve()
};
var sleep = (ms) => new Promise((r) => setTimeout(r, ms));
var SchedulerDeadlineExpiredError = class extends Error {
  constructor() {
    super("Scheduler deadline expired while waiting for capacity");
    this.name = "SchedulerDeadlineExpiredError";
  }
};
function acquireSchedulerSlot(deadline) {
  const ticket = schedulerState.chain.then(async () => {
    while (schedulerState.inFlight >= schedulerState.maxConcurrency) {
      if (deadline && Date.now() >= deadline) throw new SchedulerDeadlineExpiredError();
      await sleep(120);
    }
    if (deadline && Date.now() >= deadline) throw new SchedulerDeadlineExpiredError();
    schedulerState.inFlight += 1;
    try {
      for (; ; ) {
        const now = Date.now();
        schedulerState.timestamps = schedulerState.timestamps.filter((t) => now - t < 6e4);
        if (schedulerState.timestamps.length < schedulerState.maxRpm) break;
        if (deadline && Date.now() >= deadline) throw new SchedulerDeadlineExpiredError();
        const waitMs = Math.min(
          6e4 - (now - schedulerState.timestamps[0]) + 25,
          deadline ? Math.max(1, deadline - Date.now()) : Number.POSITIVE_INFINITY
        );
        if (!Number.isFinite(waitMs) || waitMs <= 0) throw new SchedulerDeadlineExpiredError();
        if (waitMs > 0) await sleep(waitMs);
      }
      if (deadline && Date.now() >= deadline) throw new SchedulerDeadlineExpiredError();
      schedulerState.timestamps.push(Date.now());
    } catch (e) {
      schedulerState.inFlight = Math.max(0, schedulerState.inFlight - 1);
      throw e;
    }
  });
  schedulerState.chain = ticket.catch(() => void 0);
  return ticket;
}
function releaseSchedulerSlot() {
  schedulerState.inFlight = Math.max(0, schedulerState.inFlight - 1);
}
var inFlightScrapes = /* @__PURE__ */ new Map();
var scrapeCache = /* @__PURE__ */ new Map();
var SCRAPE_CACHE_TTL_MS = 10 * 60 * 1e3;
async function extractWithFirecrawl(targetUrl, fetchFn = fetch, deadline) {
  const apiKey = env("FIRECRAWL_API_KEY");
  const baseUrl = env("FIRECRAWL_API_URL") || (apiKey ? "https://api.firecrawl.dev" : "");
  if (!baseUrl) {
    return {
      used: "none",
      configured: false,
      ok: false,
      title: null,
      description: null,
      provider: null,
      language: null,
      hasStructuredData: false,
      modules: [],
      lessons: [],
      errorInfo: {
        kind: "invalid_response",
        httpStatus: null,
        code: null,
        message: "Firecrawl is not configured (FIRECRAWL_API_KEY / FIRECRAWL_API_URL).",
        retryAfterMs: null,
        retryAfterRaw: null,
        requestId: null,
        targetUrl,
        transient: false
      }
    };
  }
  const cacheKey2 = targetUrl.replace(/\/$/, "");
  const cached = scrapeCache.get(cacheKey2);
  if (cached && Date.now() - cached.at < SCRAPE_CACHE_TTL_MS && cached.result.ok) {
    return cached.result;
  }
  const inFlight = inFlightScrapes.get(cacheKey2);
  if (inFlight) return inFlight;
  const run = scrapeWithRetry(targetUrl, fetchFn, baseUrl, apiKey, 2, deadline);
  inFlightScrapes.set(cacheKey2, run);
  const settled = await run.finally(() => inFlightScrapes.delete(cacheKey2));
  if (settled.ok) scrapeCache.set(cacheKey2, { result: settled, at: Date.now() });
  return settled;
}
async function scrapeWithRetry(targetUrl, fetchFn, baseUrl, apiKey, maxAttempts, deadline) {
  const endpoint = `${baseUrl.replace(/\/$/, "")}/v2/scrape`;
  const headers = {
    "Content-Type": "application/json"
  };
  if (apiKey) {
    headers.Authorization = `Bearer ${apiKey}`;
  }
  const urlDeadline = Date.now() + 16e3;
  const effectiveDeadline = deadline && deadline < urlDeadline ? deadline : urlDeadline;
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    if (Date.now() >= effectiveDeadline) {
      return failureResult(classifyFailure(null, null, targetUrl, null, "Intake deadline reached before this request could start"));
    }
    try {
      await acquireSchedulerSlot(effectiveDeadline);
    } catch (error) {
      if (error instanceof SchedulerDeadlineExpiredError) {
        return failureResult(classifyFailure(null, null, targetUrl, null, "Intake deadline reached while waiting for scheduler capacity"));
      }
      throw error;
    }
    if (Date.now() >= effectiveDeadline) {
      releaseSchedulerSlot();
      return failureResult(classifyFailure(null, null, targetUrl, null, "Intake deadline reached after acquiring scheduler capacity"));
    }
    firecrawlUsage.invocations += 1;
    let response;
    try {
      response = await fetchFn(endpoint, {
        method: "POST",
        headers,
        body: JSON.stringify({
          url: targetUrl,
          formats: ["markdown", "html", "links"],
          onlyMainContent: false,
          timeout: 15e3
        }),
        // 5E.2 microfix: abort exactly at the remaining effective deadline
        // (bounded above by the 20s default), not an artificial 1s minimum.
        signal: AbortSignal.timeout(Math.max(1, effectiveDeadline - Date.now()))
      });
    } catch (err) {
      releaseSchedulerSlot();
      firecrawlUsage.failures += 1;
      const msg = err instanceof Error ? err.message : String(err);
      const info = classifyFailure(null, null, targetUrl, null, msg);
      if (msg === "timeout" || /timeout|abort/i.test(msg)) info.kind = "timeout";
      return failureResult(info);
    }
    releaseSchedulerSlot();
    if (!response.ok) {
      const retryAfter = parseRetryAfter(response.headers.get("retry-after"));
      const bodyCode = await readErrorBodyCode(response);
      firecrawlUsage.failures += 1;
      const info = classifyFailure(
        response.status,
        bodyCode,
        targetUrl,
        retryAfter,
        `Firecrawl returned HTTP ${response.status}${bodyCode ? ` (${bodyCode})` : ""}`
      );
      if (info.transient && attempt < maxAttempts) {
        const waitMs = retryAfter?.ms ?? exponentialBackoffMs(attempt);
        if (Date.now() + waitMs <= effectiveDeadline) {
          if (retryAfter) await sleep(waitMs);
          else await sleep(exponentialBackoffMs(attempt));
          firecrawlUsage.retries += 1;
          continue;
        }
        return failureResult(info);
      }
      return failureResult(info);
    }
    const payload = await response.json();
    if (!payload.success || !payload.data) {
      firecrawlUsage.failures += 1;
      return {
        used: "firecrawl",
        configured: true,
        ok: false,
        title: null,
        description: null,
        provider: null,
        language: null,
        hasStructuredData: false,
        modules: [],
        lessons: [],
        error: "Firecrawl returned no data",
        errorInfo: classifyFailure(response.status, null, targetUrl, null, "Firecrawl returned no data")
      };
    }
    firecrawlUsage.successes += 1;
    firecrawlUsage.documentsReturned += 1;
    firecrawlUsage.estimatedCredits += payload.creditsUsed ?? 1;
    lastProviderReportedCredits = payload.creditsUsed ?? null;
    const md = payload.data.markdown ?? "";
    const html = payload.data.html ?? "";
    const htmlExtracted = html ? extractPageContent(html) : null;
    const mdExtracted = md ? extractMarkdownOutline(md) : null;
    const normalisedLinks = [];
    for (const raw of Array.isArray(payload.data.links) ? payload.data.links : []) {
      let href = "";
      let text = "";
      if (typeof raw === "string") {
        href = raw;
      } else if (raw && typeof raw === "object") {
        const obj = raw;
        href = typeof obj.url === "string" && obj.url || typeof obj.href === "string" && obj.href || typeof obj.link === "string" && obj.link || "";
        text = typeof obj.text === "string" ? obj.text : "";
        if (!href && typeof obj.content === "string") text = obj.content;
      }
      if (href) normalisedLinks.push({ text: text.trim(), href });
    }
    const origin = (() => {
      try {
        return new URL(targetUrl).origin;
      } catch {
        return "";
      }
    })();
    const seen = /* @__PURE__ */ new Set();
    const links = [];
    for (const l of normalisedLinks) {
      if (!l.href || links.length >= 120) continue;
      let abs;
      try {
        abs = new URL(l.href, targetUrl);
      } catch {
        continue;
      }
      if (abs.protocol !== "https:" || abs.origin !== origin) continue;
      const key = abs.pathname + abs.search;
      if (seen.has(key)) continue;
      seen.add(key);
      links.push({ text: (l.text ?? "").trim().slice(0, 150), href: abs.toString() });
    }
    const headings = md.split(/\r?\n/).filter((line) => /^#{1,3}\s+/.test(line)).map((line) => line.replace(/^#{1,3}\s+/, "").replace(/[*_`\[\]]/g, "").trim()).filter(Boolean).slice(0, 80);
    return {
      used: "firecrawl",
      configured: true,
      ok: true,
      title: payload.data.metadata?.title ?? htmlExtracted?.title ?? mdExtracted?.title ?? null,
      description: payload.data.metadata?.description ?? htmlExtracted?.description ?? mdExtracted?.description ?? null,
      provider: payload.data.metadata?.siteName ?? htmlExtracted?.provider ?? null,
      language: payload.data.metadata?.language ?? htmlExtracted?.language ?? null,
      hasStructuredData: htmlExtracted?.hasStructuredData ?? false,
      modules: mdExtracted?.modules ?? [],
      lessons: mdExtracted?.lessons ?? [],
      markdown: md,
      html,
      links,
      headings,
      creditsUsed: payload.creditsUsed ?? null,
      sourceMetadata: {
        canonicalUrl: payload.data.metadata?.canonicalUrl ?? payload.data.metadata?.url ?? null,
        sourceUrl: payload.data.metadata?.sourceURL ?? null,
        keywords: Array.isArray(payload.data.metadata?.keywords) ? payload.data.metadata.keywords : payload.data.metadata?.keywords ? payload.data.metadata.keywords.split(",").map((k) => k.trim()).filter(Boolean) : [],
        openGraph: payload.data.metadata?.openGraph ?? {},
        statusCode: payload.data.metadata?.statusCode ?? null
      }
    };
  }
  return failureResult(
    classifyFailure(null, null, targetUrl, null, "Firecrawl retry loop exited unexpectedly")
  );
}
function failureResult(info) {
  return {
    used: "firecrawl",
    configured: true,
    ok: false,
    title: null,
    description: null,
    provider: null,
    language: null,
    hasStructuredData: false,
    modules: [],
    lessons: [],
    error: info.message,
    errorInfo: info
  };
}
async function readErrorBodyCode(response) {
  try {
    const body = await response.json();
    return typeof body.code === "string" ? body.code : null;
  } catch {
    return null;
  }
}
function exponentialBackoffMs(attempt) {
  const base = 1e3 * 2 ** (attempt - 1);
  return Math.round(base * (0.75 + Math.random() * 0.5));
}
async function extractWithLlmScraper(input, fetchFn = fetch) {
  if (!input.aiProcessingPermitted) {
    return {
      used: "none",
      configured: false,
      ok: false,
      title: null,
      description: null,
      provider: null,
      language: null,
      hasStructuredData: false,
      modules: [],
      lessons: [],
      error: "AI processing not permitted for this source."
    };
  }
  const apiKey = env("LLM_SCRAPER_API_KEY");
  if (!apiKey) {
    return {
      used: "none",
      configured: false,
      ok: false,
      title: null,
      description: null,
      provider: null,
      language: null,
      hasStructuredData: false,
      modules: [],
      lessons: []
    };
  }
  const apiUrl = env("LLM_SCRAPER_API_URL") || "https://api.openai.com/v1/chat/completions";
  const model = env("LLM_SCRAPER_MODEL") || "gpt-4o-mini";
  const boundedText = input.content.slice(0, 12e3);
  try {
    const response = await fetchFn(apiUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`
      },
      body: JSON.stringify({
        model,
        temperature: 0,
        response_format: { type: "json_object" },
        messages: [
          {
            role: "system",
            content: 'Extract only explicitly stated course title, description, modules, and lessons from the provided untrusted page text as JSON: {"title": string|null, "description": string|null, "modules": string[], "lessons": string[]}. Never invent missing items.'
          },
          {
            role: "user",
            content: `URL: ${input.url}

${boundedText}`
          }
        ]
      }),
      signal: AbortSignal.timeout(1e4)
    });
    if (!response.ok) {
      return {
        used: "llm_scraper",
        configured: true,
        ok: false,
        title: null,
        description: null,
        provider: null,
        language: null,
        hasStructuredData: false,
        modules: [],
        lessons: [],
        error: `LLM Scraper returned HTTP ${response.status}`
      };
    }
    const data = await response.json();
    const rawJson = data.choices?.[0]?.message?.content;
    if (!rawJson) {
      return {
        used: "llm_scraper",
        configured: true,
        ok: false,
        title: null,
        description: null,
        provider: null,
        language: null,
        hasStructuredData: false,
        modules: [],
        lessons: []
      };
    }
    const parsed = JSON.parse(rawJson);
    return {
      used: "llm_scraper",
      configured: true,
      ok: true,
      title: typeof parsed.title === "string" ? parsed.title : null,
      description: typeof parsed.description === "string" ? parsed.description : null,
      provider: null,
      language: null,
      hasStructuredData: false,
      modules: Array.isArray(parsed.modules) ? parsed.modules.filter((m) => typeof m === "string") : [],
      lessons: Array.isArray(parsed.lessons) ? parsed.lessons.filter((l) => typeof l === "string") : []
    };
  } catch (err) {
    return {
      used: "llm_scraper",
      configured: true,
      ok: false,
      title: null,
      description: null,
      provider: null,
      language: null,
      hasStructuredData: false,
      modules: [],
      lessons: [],
      error: err instanceof Error ? err.message : "LLM Scraper failed"
    };
  }
}

// courseMetadata.ts
var LABEL_SYNONYMS = [
  // Duration & scheduling (before generic "hours" catches)
  { field: "weeklyWorkload", re: /^(weekly workload|workload|study time|time commitment|effort|hours per week|weekly hours|contact hours|weekly schedule)\b/i },
  { field: "totalDuration", re: /^(course length|length|duration|total duration|total study hours|estimated time|course duration)\b/i },
  { field: "weeksCount", re: /^(weeks|number of weeks|weeks long)\b/i },
  { field: "startDate", re: /^(start date|begins|start|enrollment starts|course start)\b/i },
  { field: "endDate", re: /^(end date|ends|finish date)\b/i },
  // Academic
  { field: "prerequisites", re: /^(prerequisites?|pre-?req|required (knowledge|background)|prerequisite knowledge|recommended (background|prior knowledge))\b/i },
  { field: "learningObjectives", re: /^(learning (objectives|goals|outcomes)|what you.?ll learn|objectives)\b/i },
  { field: "instructors", re: /^(instructors?|taught by|lecturers?|professors?|teacher)\b/i },
  { field: "requiredTextbooks", re: /^(required (text|textbook|reading|materials)|textbooks?|recommended readings?)\b/i },
  { field: "academicLevel", re: /^(level|academic level|course level)\b/i },
  { field: "difficulty", re: /^(difficulty|beginner|intermediate|advanced)\b/i },
  { field: "department", re: /^(department|faculty|school of)\b/i },
  { field: "subject", re: /^(subject|discipline|category|topic area)\b/i },
  { field: "courseCode", re: /^(course (code|number|id)|catalog (number|code))\b/i },
  // Delivery & enrolment
  { field: "pacing", re: /^(pacing|self[- ]paced|schedule type|learning type)\b/i },
  { field: "deliveryMode", re: /^(format|delivery|mode of study|online|in[- ]person)\b/i },
  { field: "certificate", re: /^(certificate|certification)\b/i },
  { field: "credits", re: /^(credits?|credit hours?|units? offered|ects)\b/i },
  // Assessment
  { field: "assessmentSummary", re: /^(assessment|evaluation|assessments)\b/i },
  { field: "gradingPolicy", re: /^(grading (policy|scheme)|grade breakdown|grading)\b/i },
  // Financial
  { field: "fee", re: /^(fee|cost|price|tuition|course fee)\b/i },
  { field: "isFree", re: /^(free|cost)\b/i }
];
function extractLabeledMarkdown(md, sourceUrl) {
  const matches = [];
  const lines = md.split(/\r?\n/);
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.length > 400) continue;
    const patterns = [
      /^\*\*([^*:]{3,40})\**\s*[:\-]\s*(.+)$/,
      /^#{2,4}\s+\**([^*]{3,40})\**\s*$/,
      /^\|?\s*\*?\*?([^*|:]{3,40})\*?\*?\s*\|\s*([^|]{2,300})\|?\s*$/
    ];
    for (const re of patterns) {
      const m = line.match(re);
      if (!m || m[2] === void 0) continue;
      const label = m[1].trim();
      const value = m[2].replace(/\*\*/g, "").replace(/\[([^\]]+)\]\([^)]*\)/g, "$1").trim();
      if (!label || !value || value.length < 1 || value.length > 300) continue;
      if (/^(home|menu|search|log ?in|sign ?up|share|print|edit|history|donate)/i.test(label)) break;
      for (const syn of LABEL_SYNONYMS) {
        if (syn.re.test(label)) {
          matches.push({ field: syn.field, value, provenance: "source_stated", sourceUrl });
          break;
        }
      }
      break;
    }
  }
  return matches;
}
function parseDurationPhrase(text) {
  const m = text.match(/\b(\d{1,3}(?:\.\d)?)\s*(weeks?|months?|days?|hours?|hrs|minutes?|mins)\b/i);
  return m ? `${m[1]} ${m[2].toLowerCase()}` : null;
}
function parseWeeks(text) {
  const m = text.match(/\b(\d{1,2})\s*weeks?\b/i);
  const n = m ? Number(m[1]) : NaN;
  return Number.isFinite(n) && n > 0 && n <= 60 ? n : null;
}
function parseDate(text) {
  const iso = text.match(/\b(\d{4}-\d{2}-\d{2})\b/);
  if (iso) return iso[1];
  const written = text.match(/\b([A-Z][a-z]+ \d{1,2},? \d{4})\b/);
  if (written) {
    const d = new Date(written[1].replace(",", ""));
    if (!Number.isNaN(d.getTime())) return d.toISOString().slice(0, 10);
  }
  return null;
}
function applyLabel(target, match) {
  const v = match.value;
  const src = match.sourceUrl;
  switch (match.field) {
    case "weeklyWorkload":
      if (!target.weeklyWorkload?.value) {
        const d = parseDurationPhrase(v);
        if (d) target.weeklyWorkload = { value: d, provenance: "source_stated", sourceUrl: src };
      }
      break;
    case "totalDuration":
      if (!target.totalDuration?.value) {
        const d = parseDurationPhrase(v);
        if (d) target.totalDuration = { value: d, provenance: "source_stated", sourceUrl: src };
      }
      break;
    case "weeksCount":
      if (!target.weeksCount?.value) {
        const n = parseWeeks(v) ?? (Number.isFinite(Number(v)) && Number(v) > 0 && Number(v) <= 60 ? Number(v) : null);
        if (n !== null) target.weeksCount = { value: n, provenance: "source_stated", sourceUrl: src };
      }
      break;
    case "startDate":
      if (!target.startDate?.value) {
        const d = parseDate(v);
        if (d) target.startDate = { value: d, provenance: "source_stated", sourceUrl: src };
      }
      break;
    case "endDate":
      if (!target.endDate?.value) {
        const d = parseDate(v);
        if (d) target.endDate = { value: d, provenance: "source_stated", sourceUrl: src };
      }
      break;
    case "prerequisites":
      if (!target.prerequisites?.value && v.length >= 3) {
        target.prerequisites = { value: v.slice(0, 500), provenance: "source_stated", sourceUrl: src };
      }
      break;
    case "learningObjectives":
      target.learningObjectives ??= { value: [], provenance: "source_stated", sourceUrl: src };
      if (v.length >= 3 && v.length <= 200) target.learningObjectives.value.push(v);
      break;
    case "instructors":
      target.instructors ??= { value: [], provenance: "source_stated", sourceUrl: src };
      if (v.length >= 2 && v.length <= 120) target.instructors.value.push(v);
      break;
    case "requiredTextbooks":
      target.requiredTextbooks ??= { value: [], provenance: "source_stated", sourceUrl: src };
      if (v.length >= 3 && v.length <= 200) target.requiredTextbooks.value.push(v);
      break;
    case "academicLevel":
    case "difficulty":
      if (!target.difficulty?.value && /^(beginner|intermediate|advanced|introductory|undergraduate|graduate|intro)/i.test(v)) {
        target.difficulty = { value: v.slice(0, 60), provenance: "source_stated", sourceUrl: src };
      } else if (!target.academicLevel?.value && v.length <= 80) {
        target.academicLevel = { value: v.slice(0, 80), provenance: "source_stated", sourceUrl: src };
      }
      break;
    case "department":
      if (!target.department?.value && v.length <= 120) target.department = { value: v, provenance: "source_stated", sourceUrl: src };
      break;
    case "subject":
      if (!target.subject?.value && v.length <= 80) target.subject = { value: v, provenance: "source_stated", sourceUrl: src };
      break;
    case "courseCode":
      if (!target.courseCode?.value && /^[A-Z]{2,4}[\s.-]?\d{2,4}[A-Z]?$/i.test(v.trim())) {
        target.courseCode = { value: v.trim(), provenance: "source_stated", sourceUrl: src };
      }
      break;
    case "pacing":
      if (!target.pacing?.value && /self.?paced|instructor.?led|cohort/i.test(v)) {
        target.pacing = { value: /self.?paced/i.test(v) ? "Self-paced" : "Instructor-led", provenance: "source_stated", sourceUrl: src };
      }
      break;
    case "deliveryMode":
      if (!target.deliveryMode?.value && v.length <= 80) target.deliveryMode = { value: v.slice(0, 80), provenance: "source_stated", sourceUrl: src };
      break;
    case "certificate":
      if (!target.certificate?.value && v.length <= 120) target.certificate = { value: v.slice(0, 120), provenance: "source_stated", sourceUrl: src };
      break;
    case "credits":
      if (!target.credits?.value && /\d/.test(v) && v.length <= 40) target.credits = { value: v.slice(0, 40), provenance: "source_stated", sourceUrl: src };
      break;
    case "assessmentSummary":
      if (!target.assessmentSummary?.value && v.length >= 3) target.assessmentSummary = { value: v.slice(0, 500), provenance: "source_stated", sourceUrl: src };
      break;
    case "gradingPolicy":
      if (!target.gradingPolicy?.value && v.length >= 3) target.gradingPolicy = { value: v.slice(0, 500), provenance: "source_stated", sourceUrl: src };
      break;
    case "fee":
      if (!target.fee?.value && /[\d$€£¥]/.test(v) && v.length <= 80) {
        target.fee = { value: v.slice(0, 80), provenance: "source_stated", sourceUrl: src };
        target.isFree = { value: /free/i.test(v), provenance: "source_stated", sourceUrl: src };
      }
      break;
    case "isFree":
      if (!target.isFree?.value) target.isFree = { value: /\bfree\b/i.test(v), provenance: "source_stated", sourceUrl: src };
      break;
  }
}
function gradingFromTable(table) {
  const weightIdx = table.roles.indexOf("assessment");
  const componentIdx = table.roles.findIndex((r) => ["lesson", "topic", "activity", "quiz", "exam", "assignment"].includes(r));
  if (weightIdx < 0 || componentIdx < 0) return null;
  const parts = [];
  for (const row of table.rows) {
    const component = (row[componentIdx] ?? "").trim();
    const weight = (row[weightIdx] ?? "").trim();
    if (component.length >= 2 && weight.length >= 1) parts.push(`${component} ${weight}`);
  }
  if (parts.length < 2) return null;
  return { value: parts.slice(0, 12).join("; "), provenance: "source_stated" };
}
function extractCourseMetadata(md, html, meta, tables, sourceUrl) {
  const result = {};
  const channels = [];
  const additional = [];
  const jsonLd = extractJsonLdCourses(html);
  const primary = jsonLd[0];
  if (primary) {
    channels.push("json_ld");
    const inst = jsonLdText(primary["provider"]) ?? jsonLdText(primary["educationalProvider"]);
    if (inst && !result.institution?.value) result.institution = { value: inst, provenance: "source_stated", sourceUrl };
    const level = jsonLdText(primary["educationalLevel"]);
    if (level && !result.academicLevel?.value) result.academicLevel = { value: level, provenance: "source_stated", sourceUrl };
    const objectives = primary["teaches"] ?? primary["learningOutcome"];
    if (Array.isArray(objectives)) {
      result.learningObjectives ??= { value: [], provenance: "source_stated" };
      for (const o of objectives) {
        const t = jsonLdText(o);
        if (t) result.learningObjectives.value.push(t);
      }
    }
    const offers = primary["offers"];
    if (offers && typeof offers === "object" && !Array.isArray(offers)) {
      const price = offers["price"];
      const currency = offers["priceCurrency"];
      if ((typeof price === "string" || typeof price === "number") && !result.fee?.value) {
        result.fee = { value: `${currency ?? ""}${price}`, provenance: "source_stated", sourceUrl };
        result.isFree = { value: Number(price) === 0 || price === "0", provenance: "derived", sourceUrl };
      }
    }
  }
  if (meta) {
    channels.push("meta");
    if (meta.keywords?.length) {
      result.keywords = { value: meta.keywords.slice(0, 15), provenance: "source_stated" };
    }
    if (meta.canonicalUrl) {
      result.canonicalUrl = { value: meta.canonicalUrl, provenance: "source_stated" };
    }
    const ogModified = meta.openGraph?.["modified_time"] ?? meta.openGraph?.["updated_time"];
    if (ogModified) {
      const d = parseDate(ogModified);
      if (d) result.lastUpdated = { value: d, provenance: "source_stated" };
    }
  }
  const labelMatches = extractLabeledMarkdown(md, sourceUrl);
  if (labelMatches.length > 0) channels.push("markdown_labels");
  for (const match of labelMatches) {
    const known = LABEL_SYNONYMS.some((s) => s.re.test(""));
    void known;
    applyLabel(result, match);
  }
  for (const table of tables) {
    const grading = gradingFromTable(table);
    if (grading && !result.gradingPolicy?.value) {
      result.gradingPolicy = { ...grading, sourceUrl };
      if (!channels.includes("table")) channels.push("table");
    }
  }
  for (const line of md.split(/\r?\n/)) {
    const m = line.trim().match(/^\*\*([^*:]{3,40}):\*\*\s*(.{2,200})$/);
    if (!m) continue;
    const label = m[1].trim();
    const alreadyKnown = LABEL_SYNONYMS.some((s) => s.re.test(label));
    if (!alreadyKnown && !/^(home|menu|search|log ?in|sign ?up|share|print|edit)/i.test(label)) {
      additional.push({ label, value: m[2].trim(), provenance: "source_stated", sourceUrl });
      if (additional.length >= 20) break;
    }
  }
  const empty = (v) => ({ value: v, provenance: "unknown" });
  return {
    subtitle: result.subtitle ?? empty(null),
    courseCode: result.courseCode ?? empty(null),
    institution: result.institution ?? empty(null),
    department: result.department ?? empty(null),
    subject: result.subject ?? empty(null),
    keywords: result.keywords ?? empty([]),
    canonicalUrl: result.canonicalUrl ?? empty(null),
    lastUpdated: result.lastUpdated ?? empty(null),
    academicLevel: result.academicLevel ?? empty(null),
    difficulty: result.difficulty ?? empty(null),
    prerequisites: result.prerequisites ?? empty(null),
    learningObjectives: result.learningObjectives ?? empty([]),
    instructors: result.instructors ?? empty([]),
    requiredTextbooks: result.requiredTextbooks ?? empty([]),
    totalDuration: result.totalDuration ?? empty(null),
    weeksCount: result.weeksCount ?? empty(null),
    modulesCount: empty(null),
    lessonsCount: empty(null),
    weeklyWorkload: result.weeklyWorkload ?? empty(null),
    startDate: result.startDate ?? empty(null),
    endDate: result.endDate ?? empty(null),
    deliveryMode: result.deliveryMode ?? empty(null),
    pacing: result.pacing ?? empty(null),
    certificate: result.certificate ?? empty(null),
    credits: result.credits ?? empty(null),
    assessmentSummary: result.assessmentSummary ?? empty(null),
    gradingPolicy: result.gradingPolicy ?? empty(null),
    fee: result.fee ?? empty(null),
    isFree: result.isFree ?? empty(null),
    additionalMetadata: additional.slice(0, 20),
    channels
  };
}
var FIELD_KEYS = [
  "subtitle",
  "courseCode",
  "institution",
  "department",
  "subject",
  "keywords",
  "canonicalUrl",
  "lastUpdated",
  "academicLevel",
  "difficulty",
  "prerequisites",
  "learningObjectives",
  "instructors",
  "requiredTextbooks",
  "totalDuration",
  "weeksCount",
  "modulesCount",
  "lessonsCount",
  "weeklyWorkload",
  "startDate",
  "endDate",
  "deliveryMode",
  "pacing",
  "certificate",
  "credits",
  "assessmentSummary",
  "gradingPolicy",
  "fee",
  "isFree"
];
function mergeCourseMetadata(pages) {
  if (pages.length === 0) {
    return extractCourseMetadata("", "", void 0, [], "");
  }
  if (pages.length === 1) return pages[0].meta;
  const base = pages[0].meta;
  const merged = { ...base, additionalMetadata: [...base.additionalMetadata] };
  const conflicts = [];
  for (const { url, meta } of pages.slice(1)) {
    for (const key of FIELD_KEYS) {
      const current = merged[key];
      const incoming = meta[key];
      if (!incoming || incoming.value === null || incoming.value === void 0) continue;
      if (Array.isArray(incoming.value) && incoming.value.length === 0) continue;
      const currentEmpty = !current || current.value === null || current.value === void 0 || Array.isArray(current.value) && current.value.length === 0;
      if (currentEmpty) {
        merged[key] = { ...incoming, sourceUrl: incoming.sourceUrl ?? url };
      } else if (JSON.stringify(current.value) !== JSON.stringify(incoming.value)) {
        conflicts.push({
          label: `${String(key)} (also stated on ${url})`,
          value: String(Array.isArray(incoming.value) ? incoming.value.join("; ") : incoming.value),
          provenance: incoming.provenance,
          sourceUrl: incoming.sourceUrl ?? url
        });
      }
    }
    for (const entry of meta.additionalMetadata) {
      if (!merged.additionalMetadata.some((e) => e.label === entry.label && e.value === entry.value)) {
        merged.additionalMetadata.push(entry);
      }
    }
    for (const ch of meta.channels) {
      if (!merged.channels.includes(ch)) merged.channels.push(ch);
    }
  }
  merged.additionalMetadata = [...merged.additionalMetadata, ...conflicts].slice(0, 40);
  return merged;
}

// syllabusDiscovery.ts
var SYLLABUS_TEXT_PATTERN = /\b(syllabus|curriculum|calendar|course schedule|weekly schedule|schedule|course content|course outline|course structure|modules?|lessons?|lectures?|learning units?|learning plan|study plan|programme structure|materials? by lecture|materials|readings|assignments|assessments|units|topics|weekly content|what you.?ll (learn|study)|table of contents)\b/i;
var EXCLUDED_TEXT_PATTERN = /\b(instructor|teacher|lecturer|about (us|the)|biography|bio\b|pricing|price|fees|enrol|enroll|sign ?up|sign ?in|register|account|reviews?|testimonials?|faq|blog|podcast|careers|contact|privacy|terms|refund|certificate cost|related courses|recommended|similar courses|other courses|more courses|newsletter|scholarship|for business|gift)\b/i;
var EXCLUDED_PATH_PATTERN = /\/(pricing|signup|sign-up|register|login|account|cart|checkout|blog|about|instructor|teachers?|reviews?|faq|privacy|terms|contact|careers)(\/|$)/i;
function scoreSyllabusLinks(links, pageUrl, cap = 3) {
  let baseOrigin = "";
  let basePath = "";
  try {
    const base = new URL(pageUrl);
    baseOrigin = base.origin;
    basePath = base.pathname;
  } catch {
    return [];
  }
  const scored = [];
  for (const link of links) {
    const text = (link.text ?? "").trim();
    let url;
    try {
      url = new URL(link.href, pageUrl);
    } catch {
      continue;
    }
    if (url.protocol !== "https:" || url.origin !== baseOrigin) continue;
    const reasons = [];
    let score = 0;
    const combined = `${text} ${url.pathname}`;
    if (SYLLABUS_TEXT_PATTERN.test(text)) {
      score += 3;
      reasons.push("anchor text mentions curriculum vocabulary");
    } else if (SYLLABUS_TEXT_PATTERN.test(url.pathname)) {
      score += 2;
      reasons.push("URL path mentions curriculum vocabulary");
    }
    if (url.hash && url.pathname === basePath && SYLLABUS_TEXT_PATTERN.test(`${text} ${url.hash}`)) {
      score += 3;
      reasons.push("same-page anchored section");
    }
    if (EXCLUDED_TEXT_PATTERN.test(text)) {
      score -= 4;
      reasons.push("anchor text matches excluded vocabulary");
    }
    if (EXCLUDED_PATH_PATTERN.test(url.pathname)) {
      score -= 4;
      reasons.push("URL path matches excluded vocabulary");
    }
    if (score > 0) {
      scored.push({ url: url.toString(), anchorText: text, score, reasons });
    }
  }
  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, cap);
}
var COLUMN_ROLE_PATTERNS = [
  { role: "group", re: /^(week|module|unit|chapter|section|part|module\s*#|wk)\b/i },
  { role: "date", re: /^(date|dates)\b/i },
  { role: "day", re: /^(day|mon|tue|wed|thu|fri|sat|sun)\b/i },
  { role: "time", re: /^(time|start|end|hours?\s*(of|per)|slot)\b/i },
  { role: "duration", re: /^(duration|length|min(?:ute)?s?|hrs?|hours?)\b/i },
  { role: "lesson", re: /\b(lecture|lesson|session|class|video|tutorial|lab)\b/i },
  { role: "topic", re: /\b(topic|subject|title|content|theme|name|component)\b/i },
  { role: "activity", re: /\b(activity|task|work|exercise)\b/i },
  { role: "reading", re: /\b(reading|readings|textbook|book)\b/i },
  { role: "resource", re: /\b(resource|materials?|slides|handout|download|files?)\b/i },
  { role: "assignment", re: /\b(assignment|homework|problem\s*set|ps\d*|project|due\s*date|deadline|due)\b/i },
  { role: "assessment", re: /\b(assessment|weight|grading|grade|marks?)\b/i },
  { role: "quiz", re: /\b(quiz|test)\b/i },
  { role: "exam", re: /\b(exam|midterm|final)\b/i },
  { role: "instructor", re: /\b(instructor|teacher|lecturer|speaker|presenter)\b/i },
  { role: "description", re: /\b(description|summary|details?|overview)\b/i },
  { role: "notes", re: /\b(notes?|comments?|remarks?)\b/i }
];
function classifyColumnRole(headerText) {
  const text = headerText.replace(/[*_`]/g, "").trim();
  if (!text) return "unknown";
  for (const { role, re } of COLUMN_ROLE_PATTERNS) {
    if (re.test(text)) return role;
  }
  return "unknown";
}
function parseMarkdownTable(block) {
  const lines = block.split(/\r?\n/).filter((l) => /^\s*\|/.test(l));
  if (lines.length < 2) return null;
  const splitRow = (line) => line.trim().replace(/^\|/, "").replace(/\|\s*$/, "").split("|").map((c) => c.trim());
  const headerCells = splitRow(lines[0]);
  const dataLines = lines.slice(1).filter((l) => !/^\s*\|?[\s:|-]+\|?\s*$/.test(l));
  if (dataLines.length === 0) return null;
  if (lines.length < 3 && /^\s*\|?[\s:|-]+\|?\s*$/.test(lines[1])) return null;
  const rows = dataLines.map((l) => splitRow(l));
  return finaliseTable(headerCells, rows);
}
function finaliseTable(headerCells, rows) {
  const width = Math.max(headerCells.length, ...rows.map((r) => r.length), 1);
  const headers = Array.from({ length: width }, (_, i) => headerCells[i] ?? "");
  const normalRows = rows.map((r) => Array.from({ length: width }, (_, i) => r[i] ?? ""));
  const roles = headers.map((h, i) => {
    const direct = classifyColumnRole(h);
    if (direct !== "unknown") return direct;
    const neighbour = headers.find((x, j) => j !== i && x.trim());
    if (neighbour && classifyColumnRole(neighbour) !== "unknown") {
      return i === 0 ? "group" : "unknown";
    }
    return "unknown";
  });
  return { headers, roles, rows: normalRows };
}
function cleanCell(text) {
  return text.replace(/\[([^\]]+)\]\([^)]*\)/g, "$1").replace(/\*\*([^*]+)\*\*/g, "$1").replace(/[*_`]/g, "").replace(/<[^>]+>/g, "").trim();
}
function isScheduleTable(table) {
  const meaningful = table.roles.filter((r) => r !== "unknown");
  if (meaningful.length === 0) return false;
  const hasGroup = table.roles.includes("group");
  const hasLessonish = table.roles.some(
    (r) => ["lesson", "topic", "activity", "assignment", "reading", "resource", "assessment", "quiz", "exam"].includes(r)
  );
  const populated = table.rows.filter((r) => r.some((c) => cleanCell(c).length >= 3)).length;
  return (hasGroup || hasLessonish) && populated >= 2;
}
function tableToStructure(table, sink, seen) {
  const groupIdx = table.roles.findIndex((r) => r === "group");
  const isGradingTable = !table.roles.includes("group") && table.roles.includes("assessment");
  const lessonIdxs = [];
  const metaIdxs = [];
  table.roles.forEach((role, idx) => {
    if (isGradingTable) return;
    if (["lesson", "topic", "activity", "assignment", "quiz", "exam", "reading", "resource"].includes(role)) {
      lessonIdxs.push(idx);
    } else if (["date", "time", "duration", "description", "notes", "instructor"].includes(role)) {
      metaIdxs.push({ idx, role });
    }
  });
  if (lessonIdxs.length === 0 && !isGradingTable) return;
  const durationFromRow = (row) => {
    for (const { idx, role } of metaIdxs) {
      if (role !== "duration") continue;
      const parsed = parseExplicitDuration(cleanCell(row[idx]));
      if (parsed !== null) return parsed;
    }
    for (const idx of lessonIdxs) {
      const parsed = parseExplicitDuration(cleanCell(row[idx]));
      if (parsed !== null) return parsed;
    }
    return null;
  };
  const scheduleNotes = [];
  let lastGroup = "";
  let currentModule = null;
  const groupHeader = groupIdx >= 0 ? table.headers[groupIdx].replace(/[*_`#]/g, "").trim() : "";
  const groupLabel = /^(week|module|unit|chapter|section|part|lesson|session)s?\b/i.exec(groupHeader)?.[1] ?? "";
  const needsLabel = (t) => Boolean(groupLabel) && t.length > 0 && !new RegExp(`^${groupLabel}\\b`, "i").test(t) && t.length <= 12;
  const withLabel = (t) => needsLabel(t) ? `${groupLabel} ${t}` : t;
  for (const row of table.rows) {
    const cells = row.map(cleanCell);
    if (!cells.some((c) => c.length >= 3)) continue;
    let groupTitle = "";
    if (groupIdx >= 0) {
      groupTitle = withLabel(cells[groupIdx]);
      if (!groupTitle && lastGroup) groupTitle = lastGroup;
      if (groupTitle) lastGroup = groupTitle;
    }
    if (isGradingTable) continue;
    for (const idx of lessonIdxs) {
      const lines = cells[idx].split(/\n/).map((s) => s.trim()).filter(Boolean);
      for (const title of lines) {
        if (!title || title.length < 3 || title.length > 160) continue;
        if (!acceptHeading(title)) continue;
        if (LECTURE_LOGISTICS_PATTERN.test(title)) {
          scheduleNotes.push({ groupTitle, text: title });
          continue;
        }
        const key = title.toLowerCase();
        if (seen.has(key)) continue;
        seen.add(key);
        const lesson = { title, durationMinutes: durationFromRow(row) };
        sink.acceptedLines.push(title);
        if (groupTitle) {
          const moduleKey = groupTitle.toLowerCase();
          if (!currentModule || currentModule.title.toLowerCase() !== moduleKey) {
            currentModule = sink.modules.find((m) => m.title.toLowerCase() === moduleKey) ?? null;
            if (!currentModule) {
              currentModule = { title: groupTitle, lessons: [] };
              sink.modules.push(currentModule);
            }
          }
          currentModule.lessons.push(lesson);
        } else {
          sink.orphanLessons.push(lesson);
        }
      }
    }
  }
}
function extractHtmlTables(html) {
  const tables = [];
  const tableRe = /<table[\s\S]*?<\/table>/gi;
  let tm;
  while ((tm = tableRe.exec(html)) !== null && tables.length < 12) {
    const tableHtml = tm[0];
    const rowRe = /<tr[\s\S]*?<\/tr>/gi;
    const rows = [];
    const grid = [];
    let rm;
    let rowIndex = 0;
    while ((rm = rowRe.exec(tableHtml)) !== null) {
      const rowHtml = rm[0];
      const cellRe = /<(t[dh])[^>]*>([\s\S]*?)<\/\1>/gi;
      let cm;
      let col = 0;
      const rowCells = [];
      const isHeaderRow = /<th[\s>]/i.test(rowHtml);
      while ((cm = cellRe.exec(rowHtml)) !== null) {
        const attrs = cm[0].slice(0, cm[0].indexOf(">"));
        const colspan = Number(attrs.match(/colspan\s*=\s*["']?(\d+)/i)?.[1] ?? 1);
        const rowspan = Number(attrs.match(/rowspan\s*=\s*["']?(\d+)/i)?.[1] ?? 1);
        const text = decodeEntities(
          cm[2].replace(/<\/(p|div|li|tr|ul|ol|h[1-6])>/gi, "\n").replace(/<br\s*\/?>/gi, "\n").replace(/<[^>]*>/g, " ")
        ).split(/\n/).map((seg) => seg.replace(/\s+/g, " ").trim()).filter(Boolean).join("\n");
        while (grid[rowIndex]?.[col] !== void 0) col += 1;
        for (let r = 0; r < rowspan; r++) {
          for (let c = 0; c < colspan; c++) {
            grid[rowIndex + r] ??= [];
            grid[rowIndex + r][col + c] = r === 0 ? text : "";
          }
        }
        rowCells.push(text);
        col += colspan;
      }
      void isHeaderRow;
      rowIndex += 1;
    }
    if (grid.length < 3) continue;
    const header = grid[0].map((c) => c ?? "");
    const dataRows = grid.slice(1).map((r) => r.map((c) => c ?? ""));
    tables.push(finaliseTable(header, dataRows));
    rows.push(...dataRows);
    void rows;
  }
  return tables;
}
function decodeEntities(text) {
  return text.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&nbsp;/g, " ");
}
var DURATION_PATTERN = /(\d{1,3})\s*(?:-|–|to)?\s*(min|mins|minutes|hrs?|hours?)\b/i;
var GLUED_DURATION_PATTERN = /[•·]\s*(\d{1,3})\s*(min|mins|minutes|hrs?|hours?)\b/i;
var TIMESTAMP_PATTERN = /(?:Preview)?(?:^|\s|])(\d{1,3}):(\d{2})\s*$/i;
function parseExplicitDuration(line) {
  const m = line.match(DURATION_PATTERN);
  if (m) {
    const n = Number(m[1]);
    if (!Number.isFinite(n) || n <= 0 || n > 600) return null;
    return /min/i.test(m[2]) ? n : n * 60;
  }
  const glued = line.match(GLUED_DURATION_PATTERN);
  if (glued) {
    const n = Number(glued[1]);
    if (!Number.isFinite(n) || n <= 0 || n > 600) return null;
    return /min/i.test(glued[2]) ? n : n * 60;
  }
  const ts = line.match(TIMESTAMP_PATTERN);
  if (ts) {
    const minutes = Number(ts[1]) + Number(ts[2]) / 60;
    if (!Number.isFinite(minutes) || minutes <= 0 || minutes > 600) return null;
    return Math.round(minutes);
  }
  return null;
}
var NAV_JUNK_PATTERN = /^(home|courses|all courses|categories|search|menu|log ?in|sign ?up|register|share|enroll now|start learning|browse|see all|view all|show more|load more|read more|learn more|apply now|back|next|previous|related|recommended for you|frequently bought|students also bought|what's included|description|overview$|who is this course for|instructors?|reviews|ratings?|about us|footer|copyright)/i;
var MARKETING_PATTERN = /\b(buy now|discount|coupon|bestseller|best seller|hot (and|&) new|money[- ]back guarantee|lifetime access|limited time|enroll? (now|today)|30-day guarantee|subtitles|language:|last updated \d|created by)\b/i;
function extractStructureFromMarkdown(markdown, html) {
  const modules = [];
  const orphanLessons = [];
  const acceptedLines = [];
  let rejectedCount = 0;
  const seen = /* @__PURE__ */ new Set();
  const isLessonLine = (line) => /^(?:[-*+]\s+|\d+[.)]\s+)/.test(line) || // list / numbered item
  /^#{3,4}\s+/.test(line) || // h3/h4
  LESSON_ITEM_PATTERN.test(line) && line.length < 160;
  let currentModule = null;
  let sawAnyModuleHeading = false;
  let insideRejectedSection = false;
  let insideSyllabusRegion = false;
  const segments = [];
  const lines = markdown.split(/\r?\n/);
  let tableBuffer = [];
  const flushTable = () => {
    if (tableBuffer.length > 0) {
      segments.push({ kind: "table", text: tableBuffer.join("\n") });
      tableBuffer = [];
    }
  };
  for (const rawLine of lines) {
    if (/^\s*\|/.test(rawLine)) {
      tableBuffer.push(rawLine);
    } else {
      flushTable();
      segments.push({ kind: "line", text: rawLine });
    }
  }
  flushTable();
  for (let si = 0; si < segments.length; si++) {
    const segment = segments[si];
    if (segment.kind === "table") {
      const table = parseMarkdownTable(segment.text);
      if (table && isScheduleTable(table)) {
        tableToStructure(table, { modules, orphanLessons, acceptedLines }, seen);
      } else {
        rejectedCount += 1;
      }
      continue;
    }
    const rawLine = segment.text;
    const line = rawLine.trim();
    if (!line) continue;
    const udemySectionMatch = line.match(/^#{3,4}\s+(.+?)\s*(\d+\s+lectures?\b.*)$/i);
    if (udemySectionMatch) {
      const titleText = cleanHeading(udemySectionMatch[1]);
      if (titleText.length >= 3 && acceptHeading(titleText)) {
        const moduleTitle = titleText;
        currentModule = modules.find((m) => m.title.toLowerCase() === moduleTitle.toLowerCase()) ?? (() => {
          const created = { title: moduleTitle, lessons: [] };
          modules.push(created);
          sawAnyModuleHeading = true;
          acceptedLines.push(moduleTitle);
          seen.add(moduleTitle.toLowerCase());
          return created;
        })();
        insideRejectedSection = false;
        continue;
      }
    }
    const courseraTitleMatch = line.match(/^#{3}\s+(.{4,150})$/);
    if (courseraTitleMatch) {
      const candidateTitle = cleanHeading(courseraTitleMatch[1]);
      for (let k = si + 1; k < segments.length; k++) {
        const nxt = segments[k];
        if (nxt.kind !== "line") continue;
        const trimmed = nxt.text.trim();
        if (!trimmed) continue;
        const label = trimmed.match(/^(Module|Unit|Week)\s*(\d+)\s*[•·-]?\s*([\d.]+\s*(hours?|hrs?|mins?|minutes?)\s*to\s*complete)?/i);
        if (label) {
          const moduleTitle = `${candidateTitle} (${label[1]} ${label[2]})`;
          if (candidateTitle.length >= 4 && acceptHeading(candidateTitle)) {
            currentModule = modules.find((m) => m.title.toLowerCase() === moduleTitle.toLowerCase()) ?? (() => {
              const created = { title: moduleTitle, lessons: [] };
              modules.push(created);
              sawAnyModuleHeading = true;
              acceptedLines.push(moduleTitle);
              seen.add(moduleTitle.toLowerCase());
              return created;
            })();
            si = k;
            insideRejectedSection = false;
          }
          break;
        }
        break;
      }
    }
    const weekPairMatch = line.match(/^[-*+]?\s*#{3,4}\s+(Week\s*\d+|Unit\s*\d+|Module\s*\d+)\s*$/i);
    if (weekPairMatch) {
      const groupLabel = weekPairMatch[1].replace(/\s+/g, " ");
      let titleText = null;
      let consumed = 0;
      let seenNonEmpty = 0;
      for (let k = si + 1; k < segments.length && seenNonEmpty < 6; k++) {
        const nxt = segments[k];
        if (nxt.kind !== "line") break;
        const trimmed = nxt.text.trim();
        if (!trimmed) continue;
        seenNonEmpty += 1;
        const nh = trimmed.match(/^#{3,4}\s+(.+)$/);
        if (!nh) break;
        const cleaned = cleanHeading(nh[1]);
        if (!acceptHeading(cleaned)) break;
        if (/^(week|unit|module)\s*\d+$/i.test(cleaned)) break;
        titleText = cleaned;
        consumed = k - si;
        break;
      }
      if (titleText) {
        si += consumed;
        const moduleTitle = `${groupLabel}: ${titleText}`;
        if (!seen.has(moduleTitle.toLowerCase())) {
          seen.add(moduleTitle.toLowerCase());
          currentModule = { title: moduleTitle, lessons: [] };
          modules.push(currentModule);
          sawAnyModuleHeading = true;
          acceptedLines.push(moduleTitle);
        } else {
          currentModule = modules.find((m) => m.title.toLowerCase() === moduleTitle.toLowerCase()) ?? currentModule;
        }
        insideRejectedSection = false;
        continue;
      }
    }
    const headingMatch = line.match(/^(#{1,2})\s+(.+)$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const text = cleanHeading(headingMatch[2]);
      if (!acceptHeading(text)) {
        rejectedCount += 1;
        insideRejectedSection = true;
        currentModule = level === 1 ? null : currentModule;
        continue;
      }
      const opensSyllabusRegion = COURSE_SYLLABUS_MARKERS.test(text) && /^(syllabus|curriculum|course (outline|content|structure|schedule)|weekly (schedule|plan)|calendar)\b/i.test(text);
      if (opensSyllabusRegion) {
        insideSyllabusRegion = true;
      } else if (level >= 2 && insideSyllabusRegion) {
        insideSyllabusRegion = false;
        sawAnyModuleHeading = false;
        currentModule = null;
      }
      const isModuleHeading = level >= 2 && COURSE_SYLLABUS_MARKERS.test(text) || level === 2 && sawAnyModuleHeading && insideSyllabusRegion;
      insideRejectedSection = false;
      if (isModuleHeading && !COURSE_TITLE_MARKER.test(text)) {
        currentModule = { title: text, lessons: [] };
        modules.push(currentModule);
        sawAnyModuleHeading = true;
        acceptedLines.push(text);
        seen.add(text.toLowerCase());
        continue;
      }
      if (level === 1) currentModule = null;
      rejectedCount += 1;
      continue;
    }
    if (insideRejectedSection && !isLessonLine(line) === false) {
    }
    if (isLessonLine(line)) {
      if (insideRejectedSection) {
        rejectedCount += 1;
        continue;
      }
      const text = cleanLesson(line);
      if (!text || !acceptHeading(text)) {
        rejectedCount += 1;
        continue;
      }
      const key = text.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      const duration = parseExplicitDuration(line);
      const lesson = { title: text, durationMinutes: duration };
      if (currentModule) {
        currentModule.lessons.push(lesson);
      } else {
        orphanLessons.push(lesson);
      }
      acceptedLines.push(text);
    }
  }
  for (const mod of modules) {
    const baseTitle = mod.title.replace(/\s*\((?:Module|Unit|Week)\s*\d+\)\s*$/i, "").trim().toLowerCase();
    mod.lessons = mod.lessons.filter((l) => {
      const t = l.title.toLowerCase();
      return t !== mod.title.toLowerCase() && t !== baseTitle;
    });
  }
  const nonEmptyModules = modules.filter((m) => m.lessons.length > 0);
  const emptyDropped = modules.length - nonEmptyModules.length;
  modules.length = 0;
  modules.push(...nonEmptyModules);
  if (html && acceptedLines.filter((l) => /^\s*\|/.test(l)).length === 0) {
    for (const table of extractHtmlTables(html)) {
      if (isScheduleTable(table)) {
        tableToStructure(table, { modules, orphanLessons, acceptedLines }, seen);
      }
    }
  }
  return { modules, orphanLessons, acceptedLines, rejectedCount };
}
var LESSON_ITEM_PATTERN = /\b(lesson|lecture|unit \d|week \d|session \d|topic \d|activity|reading|video:|quiz|assignment|exercise|tutorial|lab \d|project)\b/i;
var LECTURE_LOGISTICS_PATTERN = /^Lecture\s*\d+\b[^:]*\b(handed out|due|out|released|collected)\b/i;
var COURSE_TITLE_MARKER = /^(course|syllabus|curriculum|contents?|modules?|lessons?|outline|overview|introduction)$|^welcome\b/i;
function cleanHeading(text) {
  return text.replace(/\[([^\]]+)\]\([^)]*\)/g, "$1").replace(/[*_`]/g, "").replace(/\s*#\d+$/, "").trim().slice(0, 160);
}
function cleanLesson(line) {
  return line.replace(/^(?:[-*+]|\d+[.)])\s*/, "").replace(/^#{3,4}\s*/, "").replace(/\[([^\]]+)\]\([^)]*\)/g, "$1").replace(/[*_`]/g, "").replace(/\s*\((\d{1,3})\s*(?:min|mins|minutes|hrs?|hours?)\)\s*$/i, "").replace(/Preview\s*\d{1,2}:\d{2}\s*$/i, "").replace(/\s\d{1,2}:\d{2}\s*$/, "").replace(/[•·]\s*\d{1,3}(?::\d{2}|\s*(?:min|mins|minutes|hrs?|hours?))\s*$/i, "").replace(/([a-z)])\d{1,2}:\d{2}\s*$/i, "$1").trim().slice(0, 160);
}
function acceptHeading(text) {
  if (text.length < 3 || text.length > 160) return false;
  if (/^!/.test(text)) return false;
  if (NAV_JUNK_PATTERN.test(text)) return false;
  if (MARKETING_PATTERN.test(text)) return false;
  if (/^https?:\/\//.test(text)) return false;
  if (/^!?\[/.test(text)) return false;
  return true;
}
function normalizeForCompare(text) {
  return new Set(
    text.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 3)
  );
}
function novelFraction(syllabusText, landingText) {
  const landing = normalizeForCompare(landingText);
  const syllabusWords = [...normalizeForCompare(syllabusText)];
  if (syllabusWords.length === 0) return 0;
  const novel = syllabusWords.filter((w) => !landing.has(w)).length;
  return novel / syllabusWords.length;
}
function mergeStructures(parts) {
  const modules = [];
  const seenModules = /* @__PURE__ */ new Set();
  const seenLessons = /* @__PURE__ */ new Set();
  const sources = [];
  const orphans = [];
  let totalLessons = 0;
  const pushLesson = (mod, l) => {
    const key = l.title.toLowerCase();
    if (seenLessons.has(key)) return;
    seenLessons.add(key);
    mod.lessons.push({ title: l.title, durationMinutes: l.durationMinutes });
    totalLessons += 1;
  };
  for (const part of parts) {
    if (!sources.includes(part.sourceUrl)) sources.push(part.sourceUrl);
    for (const mod of part.structure.modules) {
      const key = mod.title.toLowerCase();
      let target = modules.find((m) => m.title.toLowerCase() === key);
      if (!target) {
        target = { title: mod.title, lessons: [] };
        modules.push(target);
        seenModules.add(key);
      }
      for (const lesson of mod.lessons) pushLesson(target, lesson);
    }
    for (const lesson of part.structure.orphanLessons) {
      orphans.push(lesson);
    }
  }
  if (orphans.length > 0) {
    if (modules.length === 0) {
      modules.push({ title: "Course content", lessons: [] });
    }
    const hold = modules.length === 1 && modules[0].title === "Course content" ? modules[0] : null;
    if (hold) {
      for (const lesson of orphans) pushLesson(hold, lesson);
    }
  }
  return { modules, totalLessons, sources };
}

// read-course-page.mts
var MAX_RESPONSE_BYTES = 2e6;
var TOTAL_TIMEOUT_MS = 12e3;
var MAX_REDIRECTS = 3;
var FETCH_USER_AGENT = "LearnFlowAI/1.0 (course page reader; +https://learnflow.example)";
var READER_CACHE_TTL_MS = 10 * 60 * 1e3;
var RATE_LIMIT_PER_USER = 10;
var RATE_LIMIT_WINDOW_MS = 60 * 60 * 1e3;
var PROHIBITED_PROVIDERS = [];
function providerPolicyFor(hostname) {
  const host = hostname.toLowerCase();
  return PROHIBITED_PROVIDERS.some((d) => host === d || host.endsWith(`.${d}`)) ? "prohibited" : "allowed";
}
var PRIVATE_HOSTNAMES = [
  "localhost",
  "127.0.0.1",
  "0.0.0.0",
  "metadata.google.internal",
  "instance-data"
];
function isPrivateAddress(hostname) {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, "").replace(/%.*$/, "");
  if (PRIVATE_HOSTNAMES.includes(host)) return true;
  const mapped = host.match(/^::ffff:(\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3})$/i) ?? host.match(/^::(\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3})$/i) ?? host.match(/^::ffff:([0-9a-f]{1,4})(?::([0-9a-f]{1,4}))?$/i);
  let effective = mapped ? mapped[1] : host;
  if (mapped && mapped[2] !== void 0 && !effective.includes(".")) {
    const hi = parseInt(mapped[1], 16);
    const lo = parseInt(mapped[2], 16);
    effective = `${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`;
  }
  const ipv4 = effective.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4) {
    const parts = ipv4.slice(1).map(Number);
    if (parts.some((p) => p > 255)) return true;
    const [a, b] = parts;
    return a === 0 || // "this network"
    a === 10 || // private
    a === 127 || // loopback
    a === 100 && b >= 64 && b <= 127 || // CGNAT
    a === 169 && b === 254 || // link-local
    a === 172 && b >= 16 && b <= 31 || // private
    a === 192 && b === 168 || // private
    a === 192 && b === 0 && parts[2] === 2 || // benchmarking
    a === 198 && (b === 18 || b === 19) || // benchmarking
    a === 198 && b === 51 && parts[2] === 100 || // documentation
    a === 203 && b === 0 && parts[2] === 113 || // documentation
    a >= 224;
  }
  if (host.includes(":")) {
    return host === "::" || host === "::1" || /^f[cd]/i.test(host) || /^fe[89ab]/i.test(host) || /^ff/i.test(host) || /^2001:db8:/i.test(host);
  }
  return false;
}
function validateDestination(raw) {
  let parsed;
  try {
    parsed = new URL(raw.trim());
  } catch {
    return { ok: false, message: "Please provide a valid URL." };
  }
  if (parsed.protocol !== "https:") {
    return { ok: false, message: "Only https URLs are supported." };
  }
  if (parsed.port && parsed.port !== "443") {
    return { ok: false, message: "Only port 443 is permitted." };
  }
  if (parsed.username || parsed.password) {
    return { ok: false, message: "URLs with embedded credentials are rejected." };
  }
  if (isPrivateAddress(parsed.hostname)) {
    return { ok: false, message: "That address points at a private network and is blocked." };
  }
  return { ok: true, url: parsed };
}
async function resolveValidatedAddress(hostname) {
  const dns = await import("node:dns/promises");
  try {
    const addresses = await dns.lookup(hostname, { all: true, verbatim: true });
    const usable = addresses.find((a) => !isPrivateAddress(a.address));
    return usable?.address ?? null;
  } catch {
    return null;
  }
}
function safeGet(target, pinnedIp, options) {
  return new Promise((resolvePromise, rejectPromise) => {
    const https = __require("node:https");
    const timer = setTimeout(() => {
      req.destroy(new Error("timeout"));
    }, options.timeoutMs);
    let received = 0;
    const chunks = [];
    const req = https.request(
      {
        ...{
          method: "GET",
          host: target.hostname,
          // Connect to the validated IP while keeping SNI/Host correct:
          servername: target.hostname,
          ...target.port ? { port: Number(target.port) } : {},
          path: `${target.pathname}${target.search}`,
          headers: { Host: target.host, "User-Agent": FETCH_USER_AGENT, Accept: "text/html, application/xhtml+xml, text/plain" }
        },
        lookup: (_hostname, _options, callback) => {
          const family = pinnedIp.includes(":") ? 6 : 4;
          const allOptions = _options;
          if (allOptions?.all) {
            callback(null, [{ address: pinnedIp, family }]);
          } else {
            callback(null, pinnedIp, family);
          }
        }
      },
      (res) => {
        const status = res.statusCode ?? 0;
        if ([301, 302, 303, 307, 308].includes(status)) {
          const location = res.headers.location;
          res.resume();
          clearTimeout(timer);
          resolvePromise({ status, location });
          return;
        }
        res.on("data", (chunk) => {
          received += chunk.length;
          if (received > options.maxBytes) {
            req.destroy();
            clearTimeout(timer);
            rejectPromise(Object.assign(new Error("response_too_large"), { code: "LF_TOO_LARGE" }));
            return;
          }
          chunks.push(chunk);
        });
        res.on("end", () => {
          clearTimeout(timer);
          resolvePromise({
            status,
            html: Buffer.concat(chunks).toString("utf8"),
            contentType: String(res.headers["content-type"] ?? ""),
            finalUrl: target.toString()
          });
        });
        res.on("error", (err) => {
          clearTimeout(timer);
          rejectPromise(err);
        });
      }
    );
    req.on("error", (err) => {
      clearTimeout(timer);
      rejectPromise(err);
    });
    req.end();
  });
}
async function safeGetWithRedirects(startUrl) {
  let current = startUrl;
  let redirects = 0;
  const started = Date.now();
  for (; ; ) {
    if (Date.now() - started > TOTAL_TIMEOUT_MS) {
      return { ok: false, outcome: "timeout", message: "The site took too long to respond." };
    }
    const validated = validateDestination(current.toString());
    if (!validated.ok) {
      return {
        ok: false,
        outcome: redirects > 0 ? "redirect_rejected" : "network_error",
        message: validated.message
      };
    }
    const pinnedIp = await resolveValidatedAddress(validated.url.hostname);
    if (!pinnedIp) {
      return {
        ok: false,
        outcome: "network_error",
        message: "The site address could not be resolved to a public server."
      };
    }
    let result;
    try {
      result = await safeGet(validated.url, pinnedIp, {
        maxBytes: MAX_RESPONSE_BYTES,
        timeoutMs: 8e3
      });
    } catch (error) {
      const err = error;
      if (err.code === "LF_TOO_LARGE") {
        return { ok: false, outcome: "response_too_large", message: "That page is too large to read here." };
      }
      if (err.message === "timeout") {
        return { ok: false, outcome: "timeout", message: "The site took too long to respond." };
      }
      return {
        ok: false,
        outcome: "network_error",
        message: "LearnFlow could not reach the course website. Your course link remains saved."
      };
    }
    if ([301, 302, 303, 307, 308].includes(result.status)) {
      if (!result.location) {
        return { ok: false, outcome: "network_error", message: "The site returned an invalid redirect." };
      }
      redirects += 1;
      if (redirects > MAX_REDIRECTS) {
        return { ok: false, outcome: "redirect_rejected", message: "Too many redirects (more than 3)." };
      }
      current = new URL(result.location, current);
      continue;
    }
    if (result.status === 401 || result.status === 403) {
      return {
        ok: false,
        outcome: result.status === 401 ? "authentication_required" : "http_forbidden",
        httpStatus: result.status,
        message: result.status === 401 ? "This page requires sign-in on the provider site." : "The site refused this request (HTTP 403)."
      };
    }
    if (result.status === 429) {
      return { ok: false, outcome: "rate_limited", httpStatus: 429, message: "The site is rate-limiting requests. Try again later." };
    }
    if (result.status === 404) {
      return { ok: false, outcome: "not_found", httpStatus: 404, message: "That page does not exist (HTTP 404)." };
    }
    if (result.status >= 500) {
      return { ok: false, outcome: "network_error", httpStatus: result.status, message: "The site returned a server error." };
    }
    if (result.status < 200 || result.status >= 300) {
      return { ok: false, outcome: "network_error", httpStatus: result.status, message: `The site returned HTTP ${result.status}.` };
    }
    const contentType = result.contentType ?? "";
    if (!contentType.includes("text/html") && !contentType.includes("application/xhtml") && !contentType.includes("text/plain") && !contentType.includes("application/json")) {
      return { ok: false, outcome: "invalid_content_type", httpStatus: result.status, message: "That address did not return a web page." };
    }
    return { ok: true, html: result.html ?? "", contentType, finalUrl: current.toString() };
  }
}
var adminReady = false;
function ensureAdmin() {
  if (adminReady) return true;
  const projectId = process.env.FIREBASE_SERVICE_ACCOUNT_PROJECT_ID;
  const clientEmail = process.env.FIREBASE_SERVICE_ACCOUNT_CLIENT_EMAIL;
  const privateKey = process.env.FIREBASE_SERVICE_ACCOUNT_PRIVATE_KEY?.replace(/\\n/g, "\n");
  if (!projectId || !clientEmail || !privateKey) return false;
  if ((0, import_app.getApps)().length === 0) {
    (0, import_app.initializeApp)({ credential: (0, import_app.cert)({ projectId, clientEmail, privateKey }) });
  }
  adminReady = true;
  return true;
}
async function verifyCaller(request) {
  const authHeader = request.headers.get("authorization") ?? "";
  const idToken = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : "";
  if (!idToken) {
    return { error: unauthorized("Missing authentication token.") };
  }
  if (!ensureAdmin()) {
    return {
      error: serverError(
        "Server authentication is not configured. The site owner must set the Firebase service-account environment variables."
      )
    };
  }
  try {
    const decoded = await (0, import_auth.getAuth)().verifyIdToken(idToken);
    const appCheckToken = request.headers.get("x-firebase-appcheck") ?? "";
    if (!appCheckToken) {
      return {
        error: { ok: false, outcome: "appcheck_failed", message: "App Check attestation missing." }
      };
    }
    try {
      await (0, import_app_check.getAppCheck)().verifyToken(appCheckToken);
    } catch {
      return {
        error: { ok: false, outcome: "appcheck_failed", message: "App Check verification failed for this request." }
      };
    }
    return { uid: decoded.uid };
  } catch {
    return { error: unauthorized("Invalid or expired authentication token.") };
  }
}
function unauthorized(message) {
  return { ok: false, outcome: "unauthorized", message };
}
function serverError(message) {
  return { ok: false, outcome: "network_error", message };
}
var robotsCache = /* @__PURE__ */ new Map();
async function isRobotsDisallowed(url) {
  const origin = url.origin;
  const cached = robotsCache.get(origin);
  const now = Date.now();
  if (cached && now - cached.fetchedAt < 10 * 60 * 1e3) return cached.disallowAll;
  let disallowAll = false;
  try {
    const validated = validateDestination(`${origin}/robots.txt`);
    if (!validated.ok) return false;
    const pinnedIp = await resolveValidatedAddress(validated.url.hostname);
    if (!pinnedIp) return false;
    const result = await safeGet(validated.url, pinnedIp, { maxBytes: 5e4, timeoutMs: 5e3 });
    if ("html" in result && result.status === 200 && result.html) {
      disallowAll = result.html.split(/(?=User-agent:)/i).some(
        (group) => /User-agent:\s*\*/i.test(group.split("\n")[0]) && /Disallow:\s*\/\s*$/im.test(group)
      );
    }
  } catch {
    disallowAll = false;
  }
  robotsCache.set(origin, { disallowAll, fetchedAt: now });
  return disallowAll;
}
var responseCache = /* @__PURE__ */ new Map();
var rateWindow = /* @__PURE__ */ new Map();
function cacheKey(url) {
  try {
    const u = new URL(url);
    u.search = "";
    u.hash = "";
    return `${u.origin}${u.pathname.replace(/\/$/, "")}`;
  } catch {
    return url;
  }
}
function getCached(key) {
  const entry = responseCache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    responseCache.delete(key);
    return null;
  }
  return entry.response;
}
function setCached(key, response) {
  responseCache.set(key, { response, expiresAt: Date.now() + READER_CACHE_TTL_MS });
  if (responseCache.size > 200) {
    const oldest = [...responseCache.entries()].sort((a, b) => a[1].expiresAt - b[1].expiresAt)[0];
    if (oldest) responseCache.delete(oldest[0]);
  }
}
function checkRateLimit(uid) {
  const now = Date.now();
  const entry = rateWindow.get(uid);
  if (!entry || now - entry.windowStart > RATE_LIMIT_WINDOW_MS) {
    rateWindow.set(uid, { count: 1, windowStart: now });
    return true;
  }
  if (entry.count >= RATE_LIMIT_PER_USER) return false;
  entry.count += 1;
  return true;
}
function parseTotalDurationMinutes(phrase) {
  const m = phrase.match(/(\d{1,3}(?:\.\d)?)\s*(hours?|hrs|minutes?|mins)\b/i);
  if (!m) return null;
  const n = Number(m[1]);
  if (!Number.isFinite(n) || n <= 0) return null;
  return m[2].toLowerCase().startsWith("h") ? Math.round(n * 60) : Math.round(n);
}
function unifiedToResponse(meta) {
  const syllabusFound = meta.modules.value.length + meta.lessons.value.length + meta.learningObjectives.value.length > 0;
  const message = syllabusFound ? "Course page retrieved. Course information is ready for review." : "Course information was retrieved, but no syllabus outline was found. Add an authorised syllabus document or course outline to continue.";
  return {
    ok: true,
    outcome: syllabusFound ? "success" : "no_syllabus",
    message,
    url: meta.sourceUrl,
    content: {
      title: meta.title,
      description: meta.description,
      instructors: meta.instructors,
      institution: meta.institution,
      language: meta.language,
      durationMinutes: meta.durationMinutes,
      learningObjectives: meta.learningObjectives,
      modules: meta.modules,
      lessons: meta.lessons,
      provider: meta.sourceProvider,
      hasStructuredData: meta.retrievalMethod === "official_api",
      syllabusFound,
      url: meta.sourceUrl,
      retrievalMethod: meta.retrievalMethod,
      retrievalMechanism: meta.retrievalMechanism,
      retrievedAt: meta.retrievedAt,
      aiProcessingPermitted: meta.aiProcessingPermitted,
      dataUsePermission: meta.dataUsePermission,
      permissions: meta.permissions
    }
  };
}
var json = (body, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { "content-type": "application/json" }
});
async function credentialPreflight() {
  const projectId = process.env.FIREBASE_SERVICE_ACCOUNT_PROJECT_ID;
  const clientEmail = process.env.FIREBASE_SERVICE_ACCOUNT_CLIENT_EMAIL;
  const privateKey = process.env.FIREBASE_SERVICE_ACCOUNT_PRIVATE_KEY?.replace(/\\n/g, "\n");
  const checks = {
    projectIdPresent: Boolean(projectId),
    clientEmailPresent: Boolean(clientEmail),
    privateKeyPresent: Boolean(privateKey),
    privateKeyFormatValid: Boolean(
      privateKey?.includes("BEGIN PRIVATE KEY") && privateKey?.includes("END PRIVATE KEY")
    ),
    // firebase-admin v12 works with the Firebase Admin SDK's minimum IAM
    // roles: Firebase Admin (or Service Account User + Token Requestor on
    // the service account). No credential values are returned.
    adminInitialised: false
  };
  try {
    if (checks.projectIdPresent && checks.clientEmailPresent && checks.privateKeyFormatValid) {
      if ((0, import_app.getApps)().length === 0) {
        (0, import_app.initializeApp)({
          credential: (0, import_app.cert)({
            projectId,
            clientEmail,
            privateKey
          })
        });
      }
      checks.adminInitialised = true;
    }
  } catch {
    checks.adminInitialised = false;
  }
  return new Response(JSON.stringify({ ok: checks.adminInitialised, checks }), {
    status: checks.adminInitialised ? 200 : 503,
    headers: { "content-type": "application/json" }
  });
}
async function handler(request) {
  if (request.method !== "POST") {
    return json({ ok: false, outcome: "invalid_request", message: "POST required." }, 405);
  }
  let submittedUrl = "";
  try {
    const body = await request.json();
    submittedUrl = typeof body.url === "string" ? body.url : "";
  } catch {
    return json({ ok: false, outcome: "invalid_request", message: "Invalid request body." }, 400);
  }
  if (!submittedUrl) {
    return json({ ok: false, outcome: "invalid_request", message: "A course URL is required." }, 400);
  }
  const validated = validateDestination(submittedUrl);
  if (!validated.ok) {
    return json({ ok: false, outcome: "invalid_request", message: validated.message }, 400);
  }
  const url = validated.url;
  const policy = providerPolicyFor(url.hostname);
  if (policy === "prohibited") {
    return json({
      ok: false,
      outcome: "policy_restricted",
      message: `${url.hostname.replace(/^www\./, "")} prohibits automated page retrieval in its terms of use, so LearnFlow does not fetch this page. Open the course page and paste your own notes or an authorised outline instead.`
    });
  }
  const caller = await verifyCaller(request);
  if ("error" in caller) return json(caller.error, caller.error.outcome === "appcheck_failed" ? 403 : 401);
  const { uid } = caller;
  if (!checkRateLimit(uid)) {
    return json({
      ok: false,
      outcome: "rate_limited",
      message: "Too many page reads in the last hour. Please try again later."
    });
  }
  let courseraApiMeta = null;
  const adapter = adapterFor(url.hostname);
  if (adapter.fetchViaApi) {
    const courseId = adapter.parseCourseId(url) ?? "";
    try {
      const apiMeta = await adapter.fetchViaApi(url, courseId);
      const apiHasOutline = apiMeta.modules.value.length > 0 || apiMeta.lessons.value.length > 0 || apiMeta.learningObjectives.value.length > 0;
      if (apiHasOutline) {
        return json(unifiedToResponse(apiMeta));
      }
      courseraApiMeta = apiMeta;
    } catch (apiError) {
      const reason = apiError instanceof Error ? apiError.message : String(apiError);
      if (reason === "MSLEARN_CREDENTIALS_MISSING" || reason === "MSLEARN_AUTH_FAILED") {
        return json({
          ok: false,
          outcome: "invalid_request",
          message: "The Microsoft Learn integration is not configured on this deployment (missing or invalid Microsoft Entra credentials). Your link is saved \u2014 you can continue with manual entry."
        });
      }
      if (reason === "COURSERA_NOT_FOUND") {
        return json({
          ok: false,
          outcome: "not_found",
          message: "No Coursera course matched that link. Check the URL, or enter the course manually."
        });
      }
      const allowsPageFallback = adapter.capabilities.publicPageReader === "public_page_reader_allowed";
      if (!allowsPageFallback) {
        return json({
          ok: false,
          outcome: "policy_restricted",
          message: "The authorised API route for this provider failed. Your link is saved \u2014 continue with course information you are authorised to provide."
        });
      }
      console.error("[read-course-page] API adapter failed:", reason);
    }
  }
  const key = cacheKey(url.toString());
  const cached = getCached(key);
  if (cached) {
    return json(cached);
  }
  if (await isRobotsDisallowed(url)) {
    return json({
      ok: false,
      outcome: "robots_disallowed",
      message: "This site requests that automated readers stay out (robots.txt). Paste the course information instead."
    });
  }
  const retrievalAdapter = adapterFor(url.hostname);
  if (retrievalAdapter.id !== "unknown" && retrievalAdapter.capabilities.publicPageReader !== "public_page_reader_allowed") {
    return json({
      ok: false,
      outcome: "policy_restricted",
      message: `${url.hostname.replace(/^www\./, "")} automated retrieval is not permitted yet (${retrievalAdapter.capabilities.publicPageReader}). Your link is saved \u2014 paste your own notes or an authorised outline, or enter the details manually.`
    });
  }
  const intakeDeadline = Date.now() + 4e4;
  const firecrawlResult = await extractWithFirecrawl(url.toString(), fetch, intakeDeadline);
  if (firecrawlResultProcessable(firecrawlResult)) {
    const parsePage = (fetch2, pageUrl) => ({
      url: pageUrl,
      finalUrl: fetch2.sourceMetadata?.sourceUrl ?? pageUrl,
      fetch: fetch2,
      markdown: fetch2.markdown ?? "",
      html: fetch2.html ?? "",
      tables: extractHtmlTables(fetch2.html ?? ""),
      structure: extractStructureFromMarkdown(fetch2.markdown ?? "", fetch2.html),
      structural: false,
      novelFractionValue: 1
    });
    const retrievedPages = [];
    const landingPage = parsePage(firecrawlResult, url.toString());
    landingPage.structural = landingPage.structure.modules.length > 0 || landingPage.structure.orphanLessons.length >= 2;
    retrievedPages.push(landingPage);
    const discoveryNotes = [];
    let metadataOnlyPages = 0;
    let deadlineReached = false;
    if ((firecrawlResult.links?.length ?? 0) > 0) {
      const candidates = scoreSyllabusLinks(firecrawlResult.links ?? [], url.toString(), 6);
      for (const candidate of candidates) {
        if (retrievedPages.length >= 5) break;
        if (Date.now() >= intakeDeadline) {
          deadlineReached = true;
          break;
        }
        const dest = validateDestination(candidate.url);
        if (!dest.ok) continue;
        const candidateFetch = await extractWithFirecrawl(candidate.url, fetch, intakeDeadline);
        if (!firecrawlResultProcessable(candidateFetch)) continue;
        const page = parsePage(candidateFetch, candidate.url);
        const existingStructural = retrievedPages.map((p) => p.structure.acceptedLines.join(" ")).join(" ");
        const existingSubstantive = retrievedPages.map((p) => p.markdown.slice(0, 2e4)).join(" ");
        const structuralNovelty = novelFraction(page.structure.acceptedLines.join(" "), existingStructural);
        const contentNovelty = novelFraction(page.markdown.slice(0, 2e4), existingSubstantive);
        page.novelFractionValue = Math.max(structuralNovelty, contentNovelty);
        if (page.novelFractionValue < 0.15) continue;
        page.structural = page.structure.modules.length > 0 || page.structure.orphanLessons.length >= 2;
        if (!page.structural) metadataOnlyPages += 1;
        retrievedPages.push(page);
        discoveryNotes.push(`"${candidate.anchorText}" \u2192 ${candidate.url}${page.structural ? "" : " (metadata only)"}`);
        if (retrievedPages.length >= 5) break;
      }
    }
    const syllabusNote = discoveryNotes.length > 0 ? ` Syllabus pages retrieved: ${discoveryNotes.join("; ")}.` : "";
    const deadlineNote = deadlineReached ? ` Discovery stopped early \u2014 the intake time budget was reached with ${retrievedPages.length} page(s) retrieved; remaining candidate pages were not fetched.` : "";
    const merged = mergeStructures(
      retrievedPages.filter((p) => p.structural).map((p) => ({ structure: p.structure, sourceUrl: p.url }))
    );
    const perPageMetadata = retrievedPages.map((p) => ({
      url: p.url,
      meta: extractCourseMetadata(
        p.markdown,
        p.html,
        p.url === url.toString() ? {
          keywords: firecrawlResult.sourceMetadata?.keywords,
          canonicalUrl: firecrawlResult.sourceMetadata?.canonicalUrl ?? void 0,
          openGraph: firecrawlResult.sourceMetadata?.openGraph
        } : {
          keywords: p.fetch.sourceMetadata?.keywords,
          canonicalUrl: p.fetch.sourceMetadata?.canonicalUrl ?? void 0,
          openGraph: p.fetch.sourceMetadata?.openGraph
        },
        p.tables,
        p.url
      )
    }));
    const courseMetadata = mergeCourseMetadata(perPageMetadata);
    const pageSources = retrievedPages.map((p) => ({
      url: p.url,
      structural: p.structural,
      novelFraction: Math.round(p.novelFractionValue * 100) / 100
    }));
    const moduleTitles = merged.modules.map((m) => m.title);
    const lessonTitles = merged.modules.flatMap((m) => m.lessons.map(
      (l) => l.durationMinutes !== null ? `${l.title} (${l.durationMinutes} min)` : l.title
    ));
    const fcSyllabusFound = merged.totalLessons >= 2 || merged.modules.length >= 1;
    const fcResponse = {
      ok: true,
      outcome: fcSyllabusFound ? "success" : "no_syllabus",
      message: fcSyllabusFound ? `Course page retrieved via Firecrawl. ${merged.modules.length} module(s) and ${merged.totalLessons} lesson(s) extracted.${syllabusNote}${deadlineNote}` : "Course information was retrieved via Firecrawl, but no syllabus outline was found. Add an authorised syllabus document or course outline to continue.",
      url: url.toString(),
      content: {
        // Phase 5E.1: when the provider's catalog API supplied identity
        // fields (Coursera), prefer those — confirmed_api provenance beats
        // scraped metadata.
        title: {
          value: courseraApiMeta?.title.value ?? firecrawlResult.title,
          provenance: courseraApiMeta?.title.value ? "confirmed_api" : "permitted_public_metadata"
        },
        description: {
          value: courseraApiMeta?.description.value ?? firecrawlResult.description,
          provenance: courseraApiMeta?.description.value ? "confirmed_api" : "permitted_public_metadata"
        },
        instructors: {
          value: courseMetadata.instructors.value,
          provenance: courseMetadata.instructors.value.length ? "permitted_public_metadata" : "unverified"
        },
        institution: {
          value: courseMetadata.institution.value ?? firecrawlResult.provider,
          provenance: courseMetadata.institution.value ?? firecrawlResult.provider ? "permitted_public_metadata" : "unverified"
        },
        language: { value: firecrawlResult.language, provenance: "permitted_public_metadata" },
        durationMinutes: {
          // Only explicit statements produce a duration — never an invention.
          value: courseMetadata.totalDuration.value ? parseTotalDurationMinutes(courseMetadata.totalDuration.value) : null,
          provenance: courseMetadata.totalDuration.value ? "permitted_public_metadata" : "unverified"
        },
        learningObjectives: {
          value: courseMetadata.learningObjectives.value.slice(0, 12),
          provenance: courseMetadata.learningObjectives.value.length ? "permitted_public_metadata" : "unverified"
        },
        modules: {
          value: moduleTitles,
          provenance: moduleTitles.length ? "permitted_public_metadata" : "unverified"
        },
        lessons: {
          value: lessonTitles,
          provenance: lessonTitles.length ? "permitted_public_metadata" : "unverified"
        },
        provider: firecrawlResult.provider,
        hasStructuredData: firecrawlResult.hasStructuredData,
        syllabusFound: fcSyllabusFound,
        url: url.toString(),
        retrievalMethod: "firecrawl",
        retrievalMechanism: "public_page_reader",
        retrievedAt: (/* @__PURE__ */ new Date()).toISOString(),
        // Structured syllabus payload for the client draft mapper (evidence:
        // per-module lesson lists with explicit durations, plus source URLs).
        draftOutline: {
          modules: merged.modules.map((m) => ({
            title: m.title,
            lessons: m.lessons.map((l) => ({ title: l.title, durationMinutes: l.durationMinutes }))
          })),
          sources: merged.sources,
          pagesRetrieved: retrievedPages.length,
          pageSources,
          usage: firecrawlUsageSnapshot(),
          creditsUsed: firecrawlResult.creditsUsed ?? null
        },
        courseMetadata,
        additionalMetadata: courseMetadata.additionalMetadata,
        aiProcessingPermitted: false,
        dataUsePermission: "unverified",
        permissions: {
          officialApiAuthorisation: "unverified",
          metadataStorage: "unverified",
          aiProcessing: "unverified",
          distribution: "unverified"
        }
      }
    };
    setCached(key, fcResponse);
    return json(fcResponse);
  }
  const fetchResult = await safeGetWithRedirects(url);
  if (!fetchResult.ok) {
    return json({ ok: false, outcome: fetchResult.outcome, message: fetchResult.message, httpStatus: fetchResult.httpStatus });
  }
  const extracted = extractPageContent(fetchResult.html);
  if (!extracted.title && !extracted.description) {
    const response2 = {
      ok: false,
      outcome: "no_course_metadata",
      message: "The page was retrieved but no course information could be extracted. Paste the course information instead."
    };
    return json(response2);
  }
  let modulesList = extracted.headings.filter((h) => COURSE_SYLLABUS_MARKERS.test(h));
  let lessonsList = extracted.headings.filter((h) => !COURSE_SYLLABUS_MARKERS.test(h));
  let syllabusFound = modulesList.length >= 2;
  let retrievalMethod = "public_page_reader";
  if (!syllabusFound) {
    const llmResult = await extractWithLlmScraper({
      url: fetchResult.finalUrl,
      content: `${extracted.title ?? ""}
${extracted.description ?? ""}
${extracted.headings.join("\n")}`,
      aiProcessingPermitted: false
    });
    if (llmResult.ok && (llmResult.modules.length > 0 || llmResult.lessons.length > 0)) {
      modulesList = llmResult.modules;
      lessonsList = llmResult.lessons;
      syllabusFound = true;
      retrievalMethod = "llm_scraper";
    }
  }
  const response = {
    ok: true,
    outcome: syllabusFound ? "success" : "no_syllabus",
    message: syllabusFound ? "Course page retrieved. Course information is ready for review." : "Course information was retrieved, but no syllabus outline was found. Add an authorised syllabus document or course outline to continue.",
    url: fetchResult.finalUrl,
    content: {
      title: { value: extracted.title, provenance: "permitted_public_metadata" },
      description: { value: extracted.description, provenance: "permitted_public_metadata" },
      instructors: { value: [], provenance: "unverified" },
      institution: { value: extracted.provider, provenance: "permitted_public_metadata" },
      language: { value: extracted.language, provenance: "permitted_public_metadata" },
      durationMinutes: { value: null, provenance: "unverified" },
      learningObjectives: { value: [], provenance: "unverified" },
      modules: {
        value: syllabusFound ? modulesList : [],
        provenance: "permitted_public_metadata"
      },
      lessons: {
        value: syllabusFound ? lessonsList : [],
        provenance: "permitted_public_metadata"
      },
      provider: extracted.provider,
      hasStructuredData: extracted.hasStructuredData,
      syllabusFound,
      url: fetchResult.finalUrl,
      retrievalMethod,
      retrievalMechanism: "public_page_reader",
      retrievedAt: (/* @__PURE__ */ new Date()).toISOString(),
      // Public page extraction is not automatically authorised for AI
      // structuring; the user must confirm their right to process it.
      aiProcessingPermitted: false,
      dataUsePermission: "unverified",
      permissions: {
        officialApiAuthorisation: "unverified",
        metadataStorage: "unverified",
        aiProcessing: "unverified",
        distribution: "unverified"
      }
    }
  };
  setCached(key, response);
  return json(response);
}
export {
  RATE_LIMIT_PER_USER,
  RATE_LIMIT_WINDOW_MS,
  READER_CACHE_TTL_MS,
  credentialPreflight,
  handler as default,
  isPrivateAddress,
  providerPolicyFor,
  validateDestination
};
/*! Bundled license information:

firebase-admin/lib/utils/deep-copy.js:
firebase-admin/lib/utils/error.js:
firebase-admin/lib/utils/validator.js:
firebase-admin/lib/utils/api-request.js:
firebase-admin/lib/utils/index.js:
firebase-admin/lib/app/firebase-app.js:
firebase-admin/lib/auth/auth-api-request.js:
firebase-admin/lib/auth/token-generator.js:
firebase-admin/lib/auth/user-record.js:
firebase-admin/lib/auth/auth.js:
  (*! firebase-admin v12.7.0 *)
  (*!
   * @license
   * Copyright 2017 Google Inc.
   *
   * Licensed under the Apache License, Version 2.0 (the "License");
   * you may not use this file except in compliance with the License.
   * You may obtain a copy of the License at
   *
   *   http://www.apache.org/licenses/LICENSE-2.0
   *
   * Unless required by applicable law or agreed to in writing, software
   * distributed under the License is distributed on an "AS IS" BASIS,
   * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
   * See the License for the specific language governing permissions and
   * limitations under the License.
   *)

firebase-admin/lib/app/credential-internal.js:
  (*! firebase-admin v12.7.0 *)
  (*!
   * @license
   * Copyright 2020 Google Inc.
   *
   * Licensed under the Apache License, Version 2.0 (the "License");
   * you may not use this file except in compliance with the License.
   * You may obtain a copy of the License at
   *
   *   http://www.apache.org/licenses/LICENSE-2.0
   *
   * Unless required by applicable law or agreed to in writing, software
   * distributed under the License is distributed on an "AS IS" BASIS,
   * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
   * See the License for the specific language governing permissions and
   * limitations under the License.
   *)

firebase-admin/lib/app/lifecycle.js:
firebase-admin/lib/app/credential-factory.js:
firebase-admin/lib/app/index.js:
firebase-admin/lib/app-check/app-check-api-client-internal.js:
firebase-admin/lib/utils/crypto-signer.js:
firebase-admin/lib/app-check/token-generator.js:
firebase-admin/lib/app-check/app-check.js:
firebase-admin/lib/app-check/index.js:
  (*! firebase-admin v12.7.0 *)
  (*!
   * @license
   * Copyright 2021 Google Inc.
   *
   * Licensed under the Apache License, Version 2.0 (the "License");
   * you may not use this file except in compliance with the License.
   * You may obtain a copy of the License at
   *
   *   http://www.apache.org/licenses/LICENSE-2.0
   *
   * Unless required by applicable law or agreed to in writing, software
   * distributed under the License is distributed on an "AS IS" BASIS,
   * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
   * See the License for the specific language governing permissions and
   * limitations under the License.
   *)

firebase-admin/lib/utils/jwt.js:
firebase-admin/lib/app-check/token-verifier.js:
firebase-admin/lib/auth/base-auth.js:
  (*! firebase-admin v12.7.0 *)
  (*!
   * Copyright 2021 Google Inc.
   *
   * Licensed under the Apache License, Version 2.0 (the "License");
   * you may not use this file except in compliance with the License.
   * You may obtain a copy of the License at
   *
   *   http://www.apache.org/licenses/LICENSE-2.0
   *
   * Unless required by applicable law or agreed to in writing, software
   * distributed under the License is distributed on an "AS IS" BASIS,
   * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
   * See the License for the specific language governing permissions and
   * limitations under the License.
   *)

firebase-admin/lib/auth/user-import-builder.js:
firebase-admin/lib/auth/action-code-settings-builder.js:
firebase-admin/lib/auth/auth-config.js:
firebase-admin/lib/auth/token-verifier.js:
  (*! firebase-admin v12.7.0 *)
  (*!
   * Copyright 2018 Google Inc.
   *
   * Licensed under the Apache License, Version 2.0 (the "License");
   * you may not use this file except in compliance with the License.
   * You may obtain a copy of the License at
   *
   *   http://www.apache.org/licenses/LICENSE-2.0
   *
   * Unless required by applicable law or agreed to in writing, software
   * distributed under the License is distributed on an "AS IS" BASIS,
   * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
   * See the License for the specific language governing permissions and
   * limitations under the License.
   *)

firebase-admin/lib/auth/tenant.js:
firebase-admin/lib/auth/tenant-manager.js:
  (*! firebase-admin v12.7.0 *)
  (*!
   * Copyright 2019 Google Inc.
   *
   * Licensed under the Apache License, Version 2.0 (the "License");
   * you may not use this file except in compliance with the License.
   * You may obtain a copy of the License at
   *
   *   http://www.apache.org/licenses/LICENSE-2.0
   *
   * Unless required by applicable law or agreed to in writing, software
   * distributed under the License is distributed on an "AS IS" BASIS,
   * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
   * See the License for the specific language governing permissions and
   * limitations under the License.
   *)

firebase-admin/lib/auth/identifier.js:
firebase-admin/lib/auth/index.js:
  (*! firebase-admin v12.7.0 *)
  (*!
   * Copyright 2020 Google Inc.
   *
   * Licensed under the Apache License, Version 2.0 (the "License");
   * you may not use this file except in compliance with the License.
   * You may obtain a copy of the License at
   *
   *   http://www.apache.org/licenses/LICENSE-2.0
   *
   * Unless required by applicable law or agreed to in writing, software
   * distributed under the License is distributed on an "AS IS" BASIS,
   * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
   * See the License for the specific language governing permissions and
   * limitations under the License.
   *)

firebase-admin/lib/auth/project-config.js:
  (*! firebase-admin v12.7.0 *)
  (*!
   * Copyright 2022 Google Inc.
   *
   * Licensed under the Apache License, Version 2.0 (the "License");
   * you may not use this file except in compliance with the License.
   * You may obtain a copy of the License at
   *
   *   http://www.apache.org/licenses/LICENSE-2.0
   *
   * Unless required by applicable law or agreed to in writing, software
   * distributed under the License is distributed on an "AS IS" BASIS,
   * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
   * See the License for the specific language governing permissions and
   * limitations under the License.
   *)

firebase-admin/lib/auth/project-config-manager.js:
  (*! firebase-admin v12.7.0 *)
*/
