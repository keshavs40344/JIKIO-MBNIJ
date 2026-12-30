export type CustomerPreferences={receiveTransactionalSms?:boolean;receiveEmailAlerts?:boolean};
export type CustomerProfilePatch={phone?:string|null;displayName?:string|null;preferences?:CustomerPreferences};
export type CustomerProfileDetails={phone:string|null;displayName:string|null;preferences:CustomerPreferences};
export function safePreferences(value:unknown):CustomerPreferences{
 if(!value||typeof value!=="object")return {};
 const source=value as Record<string,unknown>;
 return { ...(typeof source.receiveTransactionalSms==="boolean"?{receiveTransactionalSms:source.receiveTransactionalSms}:{}), ...(typeof source.receiveEmailAlerts==="boolean"?{receiveEmailAlerts:source.receiveEmailAlerts}:{}) };
}
