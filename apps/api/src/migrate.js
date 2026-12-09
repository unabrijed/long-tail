import {migrate,db} from './store.js';try{await migrate();console.log('Database schema ready')}finally{await db?.end()}
