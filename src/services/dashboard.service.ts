import CONSTANTS from "../config/constants";
import * as DashboardRepo from "../repository/dashboard.repository";

export const getAll = async (userId: number) => {
  const result = await DashboardRepo.getAll(userId);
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
