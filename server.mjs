import serverless from "serverless-http";
import { createApi } from "../../src/api.js";

export const handler = serverless(createApi({ publicMode: true }));
