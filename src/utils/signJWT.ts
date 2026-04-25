import jwt from "jsonwebtoken";

type TPayload = {
  userId?: number;
  org_id?: number;
  role_id?: number;
  branch_id?: number;
};

export default (payload: TPayload, key: string, expiryTime: number) => {
  return jwt.sign(payload, key, {
    expiresIn: expiryTime
  });
};
