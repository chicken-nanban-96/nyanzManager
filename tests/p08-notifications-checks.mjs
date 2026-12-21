import {createNotifications,exportICS,kinds} from '../src/p08/notifications.mjs';
import {notificationChecks} from '../src/p08/notifications-checks.mjs';
const r=notificationChecks(createNotifications,exportICS,kinds);console.table(r);if(r.some(x=>!x.ok))process.exitCode=1;
