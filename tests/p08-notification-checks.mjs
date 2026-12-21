import {createNotifications,calendarIcs} from "../src/p08/notifications.mjs";
import {notificationChecks} from "../src/p08/notification-checks.mjs";
const r=notificationChecks(createNotifications,calendarIcs);console.table(r);if(r.some(x=>!x.ok))process.exitCode=1;
