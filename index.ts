import app, { PrismaDBClient } from "./src/app";
import { startAnnouncementCleanup } from "./src/services/announcement-cleanup";
import envVars from "./src/utils/env-vars";
import logger from "./src/utils/logger";

app.listen(envVars.port, () => {
  startAnnouncementCleanup(PrismaDBClient);
  logger.info(`Server is up at ${envVars.port}`);
});
