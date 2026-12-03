import { http, HttpResponse } from "msw";
import type { Business } from "@/api/types";
import { db } from "../data/db";

export const businessHandlers = [
  http.get("*/api/businesses", () =>
    HttpResponse.json<Business[]>(db.businessesFor(db.currentUser())),
  ),
];
