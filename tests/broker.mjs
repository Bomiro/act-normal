// Local MQTT-over-WS broker for the two-client online test only.
// Requires devDependencies: aedes + websocket-stream.
import http from 'http';
import {Aedes} from 'aedes';
import wsStream from 'websocket-stream';
const broker=new Aedes();
await broker.listen();
const server=http.createServer((req,res)=>res.end('mqtt ws broker'));
wsStream.createServer({server},stream=>broker.handle(stream));
server.listen(8883,()=>console.log('local mqtt ws broker on 8883'));
