import { adminHandlers } from "./admin";
import { alarmHandlers } from "./alarms";
import { authHandlers } from "./auth";
import { businessHandlers } from "./businesses";
import { controlHandlers } from "./controls";
import { dashboardHandlers } from "./dashboard";
import { equipmentHandlers } from "./equipment";
import { mlpeHandlers } from "./mlpe";
import { plantHandlers } from "./plants";
import { sessionHandlers } from "./session";
import { simulatorHandlers } from "./simulator";

export const handlers = [
  ...authHandlers,
  ...sessionHandlers,
  ...businessHandlers,
  ...alarmHandlers,
  ...dashboardHandlers,
  ...plantHandlers,
  ...controlHandlers,
  ...equipmentHandlers,
  ...mlpeHandlers,
  ...adminHandlers,
  ...simulatorHandlers,
];
