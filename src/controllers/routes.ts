import express from 'express';
import UserController from './api/v1/users.controller';
import * as BranchController from '../controllers/api/v1/branch.controller';
import * as CustomerController from '../controllers/api/v1/customers.controller';
import * as CollectionController from '../controllers/api/v1/collections.controller';
import authorization from '../middleware/Authorization/authorization';
import verifyToken from '../middleware/Authorization/verifyToken';
import { UserValidator } from '../validator';

const router = express.Router();
const verifyAuth = [authorization.isTokenFound, verifyToken];

// Users Routes
router.get(
  '/user/:userId/register',
  verifyAuth,
  UserValidator.registerValidator,
  UserController.register
);
router.post('/user/login', UserValidator.loginValidator, UserController.login);
router.get('/user/:userId/getAll', verifyAuth, UserController.getAll);
router.post(
  '/user:userId/resetPasswordFirstLogin',
  verifyAuth,
  UserController.resetPasswordAtFirst
);
router.delete('/:userId/user/delete', verifyAuth, UserController.remove);
router.put(
  '/:userId/user/update',
  verifyAuth,
  UserValidator.updateValidator,
  UserController.update
);

// Branches
router.post('/:userId/branch/create', BranchController.create);
router.get('/:userId/branches', BranchController.getAllBranches);
router.delete('/:userId/branch/:branchId', BranchController.remove);

// Customers
router.post('/:userId/customer/create', CustomerController.create);
router.get('/customers', CustomerController.getAll);
router.delete('/customer/:customerId', CustomerController.remove);

// Collections
router.post('/:userId/collections', CollectionController.create);
router.put('/:userId/collections', CollectionController.update);
router.get('/collections/:customerId', CollectionController.getAllByCustomer);

export default router;
