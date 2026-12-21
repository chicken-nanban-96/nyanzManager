import {createNotifications,exportICS,kinds} from '../src/p08/notifications-v02.mjs';
import {notificationChecks} from '../src/p08/notifications-checks.mjs';
const r=notificationChecks(createNotifications,exportICS,kinds);console.table(r);if(r.some(x=>!x.ok))process.exitCode=1;
