import { alarmHandlers } from "./alarms";
import { authHandlers } from "./auth";
import { businessHandlers } from "./businesses";
import { sessionHandlers } from "./session";

export const handlers = [
  ...authHandlers,
  ...sessionHandlers,
  ...businessHandlers,
  ...alarmHandlers,
];
