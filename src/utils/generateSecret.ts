import crypto from "crypto";
import env from "./env-vars";

export const generateSecret = () => {
  return crypto.randomBytes(Number(env.token.secretByteLength)).toString("hex");
};
