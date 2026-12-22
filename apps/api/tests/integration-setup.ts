import { serveDurableObjects } from "./helpers/durable-objects.js";
import { warmDatabase } from "./helpers/warm-database.js";

serveDurableObjects();
await warmDatabase();
