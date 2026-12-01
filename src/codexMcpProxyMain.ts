import {iniciarProxyCodex} from "./codexMcpProxy";
void iniciarProxyCodex().catch(()=>{process.stderr.write("No se pudo iniciar el puente oficial de Meta. Revisa la conexión de Codex.\n");process.exitCode=1;});
