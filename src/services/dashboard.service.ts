import CONSTANTS from "../config/constants";
import * as DashboardRepo from "../repository/dashboard.repository";
import { AuthRequest } from "../types/type";

export const getAll = async (currentUser: AuthRequest["user"]) => {
  const result = await DashboardRepo.getAll(currentUser);
  if (result) {
    return {
      status: CONSTANTS.STATUS_CODE.STATUS_200,
      message: result
    };
  }
  return {
    status: CONSTANTS.STATUS_CODE.STATUS_500,
    message: "Error"
  };
};
