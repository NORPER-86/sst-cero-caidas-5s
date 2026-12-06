export interface RadioMessage {
  readonly id: string;
  readonly sender: string;
  readonly text: string;
  readonly isUnsafeOrder: boolean;
}

export const RADIO_EVENTS: readonly RadioMessage[] = Object.freeze([
  {
    id: 'rad-1',
    sender: 'Supervisor de Turno',
    text: '¡El camión de Solmex ya llegó al muelle! Deja de señalizar y ayuda a mover esas cajas ya.',
    isUnsafeOrder: true
  },
  {
    id: 'rad-2',
    sender: 'Supervisor de Turno',
    text: 'Recuerda: en Oficina hay simulacro de evacuación en breve. Revisa que los pasillos estén libres.',
    isUnsafeOrder: false
  },
  {
    id: 'rad-3',
    sender: 'Mantenimiento',
    text: 'Reportaron fuga de aceite en Taller. Limpiar solo con trapeador no sirve, usa bandeja.',
    isUnsafeOrder: false
  }
]);
