const windowsOnlySelfHealing = new Set(["restart_spooler","restart_windows_audio","restart_explorer"]);
export function endpointActionSupportedOnPlatform(os:unknown,action:string) {
 if(os==="windows")return true;
 if(os==="linux")return !windowsOnlySelfHealing.has(action);
 return false;
}
export function agentStateTone(value?:string):"success"|"warning"|"danger"|"info"|"neutral" {
 if(!value)return "neutral";
 const words=value.toLowerCase().split(/[_\s-]+/);
 if(words.some(w=>["failed","error","critical","blocked","denied","unauthorized"].includes(w)))return "danger";
 if(words.some(w=>["not","inactive","unsupported","unverified","disabled","degraded","pending","warning","conserve","drift","required"].includes(w)))return "warning";
 if(words.some(w=>["healthy","active","normal","verified","authorized","ready","current"].includes(w)))return "success";
 return "info";
}
