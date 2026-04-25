import generateSalt from "./generateSalt";
import Endpoints from "./env-vars";
import generateHash from "./generateHash";

const generateHashedString = (data: string) => {
  const salt = generateSalt(Endpoints.saltRounds);
  return generateHash(data, salt);
};

export default generateHashedString;
