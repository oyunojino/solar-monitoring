import { http } from "msw";
import { db } from "../data/db";
import { withAuth } from "./http";

export const businessHandlers = [
  http.get(
    "*/api/businesses",
    withAuth((_args, me) => Response.json(db.businessesFor(me))),
  ),
];
