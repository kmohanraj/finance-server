import app from "./src/app";
import envVars from "./src/utils/env-vars";
import logger from "./src/utils/logger";

app.listen(envVars.port, () => {
  logger.info(`Server is up at ${envVars.port}`);
});
