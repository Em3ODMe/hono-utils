import type { SanitizeResult, SecurityAlert } from '../types';

export class ThreatAlertError extends Error {
  public readonly alert: SecurityAlert;
  public readonly result: SanitizeResult;

  constructor(alert: SecurityAlert, result: SanitizeResult) {
    super(
      `Threat detected in ${alert.source} "${alert.fieldName}": ${alert.threat}`
    );
    this.name = 'ThreatAlertError';
    this.alert = alert;
    this.result = result;
    Object.setPrototypeOf(this, ThreatAlertError.prototype);
  }
}
