import { Concurso } from '../models/concurso.model';

export interface DeadlineInfo {
  label: string;
  daysLeft: number | null;
  urgency: 'critical' | 'warning' | 'normal' | 'past' | 'none';
}

function parseIsoDateLocal(dateStr: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(dateStr.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  return new Date(year, month, day);
}

export function diffDaysFromToday(dateStr: string | null | undefined): number | null {
  if (!dateStr) return null;
  const target = parseIsoDateLocal(dateStr);
  if (!target) return null;
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const msPerDay = 86_400_000;
  return Math.round((target.getTime() - today.getTime()) / msPerDay);
}

export function getInscricaoDeadline(dateStr: string | null | undefined): DeadlineInfo {
  const days = diffDaysFromToday(dateStr);
  if (days === null) {
    return { label: 'Consultar edital', daysLeft: null, urgency: 'none' };
  }
  if (days < 0) {
    return { label: 'Inscrição encerrada', daysLeft: days, urgency: 'past' };
  }
  if (days === 0) {
    return { label: 'Encerra hoje!', daysLeft: 0, urgency: 'critical' };
  }
  if (days === 1) {
    return { label: 'Encerra amanhã', daysLeft: 1, urgency: 'critical' };
  }
  if (days <= 7) {
    return { label: `Faltam ${days} dias`, daysLeft: days, urgency: 'warning' };
  }
  return { label: `Em ${days} dias`, daysLeft: days, urgency: 'normal' };
}

export function getProvaDeadline(dateStr: string | null | undefined): DeadlineInfo {
  const days = diffDaysFromToday(dateStr);
  if (days === null) {
    return { label: 'A definir', daysLeft: null, urgency: 'none' };
  }
  if (days < 0) {
    return { label: `Realizada há ${Math.abs(days)}d`, daysLeft: days, urgency: 'past' };
  }
  if (days === 0) {
    return { label: 'Prova hoje!', daysLeft: 0, urgency: 'critical' };
  }
  if (days === 1) {
    return { label: 'Prova amanhã!', daysLeft: 1, urgency: 'critical' };
  }
  if (days <= 15) {
    return { label: `Faltam ${days} dias`, daysLeft: days, urgency: 'warning' };
  }
  return { label: `Em ${days} dias`, daysLeft: days, urgency: 'normal' };
}

function toIcsDate(dateStr: string): string | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(dateStr.trim());
  if (!match) return null;
  return `${match[1]}${match[2]}${match[3]}`;
}

function nextIcsDate(dateStr: string): string | null {
  const d = parseIsoDateLocal(dateStr);
  if (!d) return null;
  d.setDate(d.getDate() + 1);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}${m}${day}`;
}

function escapeIcsText(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n');
}

export interface CalendarEventSpec {
  uid: string;
  title: string;
  dateIso: string;
  description: string;
  url?: string;
}

export function buildGoogleCalendarUrl(event: CalendarEventSpec): string | null {
  const start = toIcsDate(event.dateIso);
  const end = nextIcsDate(event.dateIso);
  if (!start || !end) return null;

  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: event.title,
    dates: `${start}/${end}`,
    details: event.url ? `${event.description}\n\n${event.url}` : event.description,
  });
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

export function buildIcsContent(events: CalendarEventSpec[]): string {
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//CronCurso//Meus Estudos//PT-BR',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
  ];

  for (const event of events) {
    const start = toIcsDate(event.dateIso);
    const end = nextIcsDate(event.dateIso);
    if (!start || !end) continue;

    lines.push(
      'BEGIN:VEVENT',
      `UID:${escapeIcsText(event.uid)}@croncurso`,
      `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${start}`,
      `DTEND;VALUE=DATE:${end}`,
      `SUMMARY:${escapeIcsText(event.title)}`,
      `DESCRIPTION:${escapeIcsText(event.description)}`
    );
    if (event.url) {
      lines.push(`URL:${event.url}`);
    }
    lines.push('END:VEVENT');
  }

  lines.push('END:VCALENDAR');
  return lines.join('\r\n');
}

export function buildConcursoCalendarEvents(concurso: Concurso): CalendarEventSpec[] {
  const events: CalendarEventSpec[] = [];
  const baseDesc = `${concurso.orgao}${concurso.banca ? ` • Banca: ${concurso.banca}` : ''}`;

  if (concurso.inscricao_fim) {
    events.push({
      uid: `inscricao-${concurso.id}`,
      title: `Fim das inscrições: ${concurso.titulo}`,
      dateIso: concurso.inscricao_fim,
      description: `Último dia para inscrição. ${baseDesc}`,
      url: concurso.source_url,
    });
  }

  if (concurso.data_prova) {
    events.push({
      uid: `prova-${concurso.id}`,
      title: `Prova: ${concurso.titulo}`,
      dateIso: concurso.data_prova,
      description: `Dia da prova. ${baseDesc}`,
      url: concurso.source_url,
    });
  }

  return events;
}

export function downloadTextFile(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}
