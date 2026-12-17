export default {
  CONFIG: {
    PORT: "5000",
    JSON_FILE_LIMIT: "50mb",
    THUMBNAIL_LIMITATIONS: {
      MAX_SIZE: 1048576, // 1 MB
      MIME_TYPES: ["image/jpeg", "image/png"],
      DIMENSIONS: { WIDTH: 480, HEIGHT: 270 }
    }
  },
  ENVIRONMENTS: {
    DEV: "dev",
    PROD: "prod",
    TEST: "test"
  },
  ROLE_ID: {
    SUPER_ADMIN: "SuperAdmin",
    SUPER_ID: 1,
    ADMIN: "Admin",
    ADMIN_ID: 2,
    MANAGER: "Manager",
    MANAGER_ID: 3,
    EMPLOYEE: "Employee",
    EMPLOYEE_ID: 4
  },
  ROLES: {
    SUPER_ADMIN: {
      id: 1,
      name: "SuperAdmin"
    },
    ADMIN: {
      id: 2,
      name: "Admin"
    },
    MANAGER: {
      id: 3,
      name: "Manager"
    },
    EMPLOYEE: {
      id: 4,
      name: "Employee"
    }
  },
  STATUS_CODE: {
    STATUS_200: 200,
    STATUS_204: 204,
    STATUS_400: 400,
    STATUS_401: 401,
    STATUS_403: 403,
    STATUS_409: 409,
    STATUS_500: 500,
    STATUS_404: 404
  },
  AUTHORIZATION_RESPONSES: {
    USER_NOT_FOUND: "User Not Found",
    TOKEN_NOT_FOUND: "Authorization failed. No access token.",
    TOKEN_EXPIRED: "Session expired. Please login again."
  },
  MESSAGES: {
    SUCCESS: {
      USER: {
        USER_CREATE: "User added successfully",
        USER_UPDATE: "User record Updated",
        USER_DELETE: "User record removed",
        CHANGE_PASSWORD: "New password is updated successfully",
        LOGOUT: "Logout successful"
      },
      CUSTOMER: {
        CREATE: "Customer added successfully",
        UPDATE: "Customer updated successfully"
      },
      LOAN: {
        CREATE: "Loan added successfully",
        UPDATE: "Loan updated successfully",
        CLOSE: "Loan closed successfully"
      },
      COLLECTION: {
        CREATE: "Collection added successfully",
        UPDATE: "Collection updated successfully",
        DELETE: "Collection deleted successfully"
      },
      BRANCH: {
        CREATE: "Branch added successfully",
        UPDATE: "Branch updated successfully",
        DELETE: "Branch deleted successfully"
      },
      EXPENSE: {
        CREATE: "Expense added successfully",
        UPDATE: "Expense updated successfully",
        DELETE: "Expense deleted successfully"
      },
      ORGANIZATION: {
        CREATE: "Organization added successfully",
        UPDATE: "Organization updated successfully",
        DELETE: "Organization deleted successfully",
        STATUS: "Organization status updated successfully"
      },
      SUBSCRIPTION: {
        CREATE: "Subscription plan added successfully",
        UPDATE: "Subscription plan updated successfully",
        DELETE: "Subscription plan deleted successfully"
      },
      S3: {
        S3_UPLOAD: "File Uploaded Successfully",
        S3_DELETE: "File deleted successfully"
      }
    },
    ERROR: {
      TOKEN_KEY: {
        CREATE: "Error while creating the tokenKey",
        UPDATE: "Error while updating the tokenKey",
        DELETE: "Error while deleting the tokenKey",
        GET: "Error while get the tokenKey",
        ALL: "Error while retrieving the all tokenKey"
      },
      ROLE: {
        ROLE_GET: "Error while getting role record",
        GET_ALL: "Unable to get the role"
      },
      ORGANIZATION: {
        CREATE: "Unable to create the organization",
        UPDATE: "Unable to update the organization",
        GET_ALL: "Unable to get the organization",
        FIND_BY_ID: "Unable to find the organization",
        DELETE: "Unable to delete the organization",
        STATUS: "Unable to update the status",
        EXISTS: "Organization already exists",
        INVALID_BILLING_CYCLE: "Invalid billing cycle"
      },
      SUBSCRIPTION: {
        CREATE: "Unable to create the subscription plan",
        UPDATE: "Unable to update the subscription plan",
        GET_ALL: "Unable to get the subscription plans",
        FIND_BY_ID: "Unable to find the subscription plan",
        DELETE: "Unable to delete the subscription plan",
        EXISTS: "Subscription plan already exists",
        IN_USE:
          "Subscription plan is assigned to an organization and cannot be deleted",
        INVALID: "Invalid subscription plan details"
      },
      GROUP: {
        CREATE: "Unable to create the group",
        GET_ALL: "Unable to get the groups"
      },
      USER: {
        EXISTS: "User already exists",
        USER_UPDATE: "Unable to update user record",
        USER_DELETE: "Unable to delete user record",
        FIND_BY_ID: "Unable to find the user",
        USER_FETCH_ALL: "Unable to retrieve user records",
        USER_GET_USER: "Unable to get user",
        NO_ACCESS: "No Access",
        USER_CREATE: "Unable to create user",
        USER_PASSWORD_NOT_MATCH: "Invalid credentials or inactive account",
        INVALID_OLD_PASSWORD: "Old password is invalid",
        USER_LOGIN: "Unable to Login",
        USER_NOT_FOUND: "User record not found",
        INVALID_FIRST_LOGIN:
          "Invalid first login attempt, User already reset the password",
        USER_INACTIVE: "Invalid credentials or inactive account",
        ALL: "Unable to retrieve the users",
        USER_LOGOUT: "Unable to logout"
      },
      CUSTOMER: {
        CREATE: "Unable to create customer",
        UPDATE: "Unable to update customer",
        ALL: "Unable to retrieve the customer"
      },
      LOAN: {
        CREATE: "Unable to create loan",
        UPDATE: "Unable to update loan",
        CLOSE: "Unable to close loan",
        NOT_FOUND: "Loan record not found",
        ALL: "Unable to retrieve the loan"
      },
      COLLECTION: {
        CREATE: "Unable to create collection",
        UPDATE: "Unable to update collection",
        ALL: "Unable to retrieve the collection",
        DELETE: "Unable to delete collection"
      },
      BRANCH: {
        CREATE: "Unable to create branch",
        UPDATE: "Unable to update branch",
        ALL: "Unable to retrieve the branch",
        DELETE: "Unable to delete branch",
        FIND_BY_ID: "Unable to find the branches"
      },
      EXPENSE: {
        CREATE: "Unable to create expense",
        UPDATE: "Unable to update expense",
        ALL: "Unable to retrieve the expense",
        DELETE: "Unable to delete expense",
        FIND_BY_ID: "Unable to find the expenses"
      },
      S3: {
        S3_UPLOAD: "Unable to upload file to S3",
        S3_DELETE: "Unable to delete file from S3"
      },
      RESIZE: "Unable to resize image"
    }
  },
  UTILS: {
    REFRESH_TOKEN_EXPIRED: "REFRESH_TOKEN_EXPIRED",
    REFRESH_ACCESS_TOKEN: "UNABLE TO REFRESH ACCESS TOKEN",
    REFRESH_TOKEN: "Unable to refresh access token",
    UNABLE_TO_GENERATE_TOKEN: "Unable to Generate Token"
  },
  PRISMA: {
    PRIMARY: "P2002"
  }
};
