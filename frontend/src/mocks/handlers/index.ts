import { businessHandlers } from "./businesses";
import { sessionHandlers } from "./session";

export const handlers = [...sessionHandlers, ...businessHandlers];
