import express from "express";
import UserController from "./api/v1/users.controller";
import * as BranchController from "../controllers/api/v1/branch.controller";
import * as CollectionController from "../controllers/api/v1/collections.controller";
import * as CustomerController from "../controllers/api/v1/customers.controller";
import * as DashboardController from "./api/v1/dashboard.controller";
import * as ExpenseController from "./api/v1/expense.controller";
import * as OrganizationController from "../controllers/api/v1/organization.controller";

import authorization from "../middleware/Authorization/authorization";
import verifyToken from "../middleware/Authorization/verifyToken";
import { UserValidator } from "../validator";

const router = express.Router();
const verifyAuth = [authorization.isTokenFound, verifyToken];

// Users Routes
router.post(
  "/user/:userId/register",
  verifyAuth,
  UserValidator.registerValidator,
  UserController.register
);
router.post("/user/login", UserValidator.loginValidator, UserController.login);
router.get("/user/:userId/getAll", verifyAuth, UserController.getAll);
router.post(
  "/user:userId/resetPasswordFirstLogin",
  verifyAuth,
  UserController.resetPasswordAtFirst
);
router.delete("/:userId/user/delete", verifyAuth, UserController.remove);
router.put(
  "/:userId/user/update/:id",
  // verifyAuth,
  UserValidator.updateValidator,
  UserController.update
);

// Organizations
router.post(
  "/:userId/organizations",
  verifyAuth,
  OrganizationController.create
);
router.put(
  "/:userId/organizations/:orgId",
  verifyAuth,
  OrganizationController.update
);
router.get("/:userId/organizations", verifyAuth, OrganizationController.getAll);
router.delete(
  "/:userId/organizations/:orgId",
  verifyAuth,
  OrganizationController.remove
);
router.delete(
  "/:userId/organizations/:orgId/hard-delete",
  verifyAuth,
  OrganizationController.hardDelete
);

// Branches
router.post("/:userId/branches", verifyAuth, BranchController.create);
router.put("/:userId/branches/:branchId", verifyAuth, BranchController.update);
router.get("/:userId/branches", verifyAuth, BranchController.getAll);
router.delete(
  "/:userId/branches/:branchId",
  verifyAuth,
  BranchController.remove
);

// Customers
router.post("/:userId/customers", verifyAuth, CustomerController.create);
router.put(
  "/:userId/customers/:customerId",
  verifyAuth,
  CustomerController.update
);
router.get("/:userId/customers/:customerId", verifyAuth, CustomerController.findByValue)
router.get("/:userId/customers", verifyAuth, CustomerController.getAll);
router.delete(
  "/:userId/customers/:customerId",
  verifyAuth,
  CustomerController.remove
);

// Collections
router.post("/:userId/collections", verifyAuth, CollectionController.create);
router.put(
  "/:userId/collections/:collectionId",
  verifyAuth,
  CollectionController.update
);
router.get(
  "/:userId/collections/:customerId",
  verifyAuth,
  CollectionController.getAll
);

// Dashboard
router.get("/:userId/dashboard", DashboardController.getAll);

// Expenses
router.post("/:userId/expenses", verifyAuth, ExpenseController.create);
router.put("/:userId/expenses/:expenseId", verifyAuth, ExpenseController.update);
router.get("/:userId/expenses", verifyAuth, ExpenseController.getAll);

export default router;
