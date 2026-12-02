'use client';

import { type FormEvent, useEffect, useState } from 'react';
import { addDoc, collection, doc, onSnapshot, orderBy, query, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase/config';

const categories = {
  reservation: 'Falha na reserva',
  pix: 'Pix aguardando confirmação',
  tickets: 'Dificuldade em Meus bilhetes',
} as const;
const statuses = { open: 'Em aberto', resolved: 'Resolvida' } as const;

type Category = keyof typeof categories;
type Status = keyof typeof statuses;
type Incident = {
  id: string;
  date: string;
  campaign: string;
  category: Category;
  description: string;
  status: Status;
  source?: 'automatic';
  eventCount?: number;
};

const supportRef = doc(db, 'master_launch', 'support');
const incidentCollection = collection(supportRef, 'incidents');
const button = 'fast-btn-primary rounded-full px-5 py-2.5 text-sm font-bold disabled:opacity-50';
const field = 'w-full rounded-xl border border-[#D9E5F7] bg-white px-3 py-2 text-sm text-[#14213A]';

function todayInBahia() {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Bahia' }).format(new Date());
}

export default function MasterLaunchTracking() {
  const [expanded, setExpanded] = useState(false);
  const [channel, setChannel] = useState('');
  const [channelReady, setChannelReady] = useState(false);
  const [incidents, setIncidents] = useState<Incident[] | null>(null);
  const [readError, setReadError] = useState(false);
  const [saving, setSaving] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ message: string; error: boolean } | null>(null);

  useEffect(() => {
    const onError = () => setReadError(true);
    const stopSupport = onSnapshot(supportRef, (snapshot) => {
      setChannel(snapshot.get('channel') ?? '');
      setChannelReady(true);
    }, onError);
    const stopIncidents = onSnapshot(query(incidentCollection, orderBy('date', 'desc')), (snapshot) => {
      setIncidents(snapshot.docs.map((entry) => ({ ...entry.data(), id: entry.id }) as Incident));
    }, onError);
    return () => {
      stopSupport();
      stopIncidents();
    };
  }, []);

  async function save(key: string, action: () => Promise<unknown>, message: string) {
    setSaving(key);
    setFeedback(null);
    try {
      await action();
      setFeedback({ message, error: false });
    } catch {
      setFeedback({ message: 'Não foi possível salvar. Confira sua conexão e tente novamente.', error: true });
    } finally {
      setSaving(null);
    }
  }

  function saveChannel(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = channel.trim();
    if (!value) return;
    void save('support', () => setDoc(supportRef, { channel: value, updatedAt: serverTimestamp() }), 'Canal de suporte salvo.');
  }

  async function addIncident(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const campaign = String(data.get('campaign') ?? '').trim();
    const description = String(data.get('description') ?? '').trim();
    if (!campaign || !description) {
      setFeedback({ message: 'Informe a campanha e descreva o ocorrido.', error: true });
      return;
    }
    await save('incident', async () => {
      await addDoc(incidentCollection, {
        date: String(data.get('date') ?? ''),
        campaign,
        category: String(data.get('category') ?? ''),
        description,
        status: 'open',
        createdAt: serverTimestamp(),
      });
      form.reset();
    }, 'Ocorrência registrada.');
  }

  const pending = incidents?.filter((entry) => entry.status === 'open').length ?? 0;
  const sortedIncidents = incidents && [...incidents].sort((a, b) => Number(b.status === 'open') - Number(a.status === 'open'));

  return (
    <section aria-label="Acompanhamento do lançamento" className="space-y-4">
      <button type="button" aria-expanded={expanded} aria-controls="launch-tracking-content"
        onClick={() => setExpanded((value) => !value)}
        className={'fast-btn-secondary inline-flex max-w-full flex-wrap items-center gap-2 rounded-full px-4 py-2.5 text-left text-sm font-bold' +
          (pending > 0 ? ' ring-2 ring-amber-500' : '')}>
        Acompanhamento do lançamento
        {pending > 0 && (
          <span className="fast-glass-pill px-2 py-0.5 text-xs">
            {pending} {pending === 1 ? 'pendência' : 'pendências'}
          </span>
        )}
      </button>
      <div id="launch-tracking-content" hidden={!expanded}
        className="fast-card space-y-6 rounded-[28px] p-5 sm:p-7">
        {readError && <p role="alert" className="text-sm text-[#BE123C]">Não foi possível carregar todos os dados. Atualize o painel e confira seu acesso Master.</p>}

        <form onSubmit={saveChannel} className="flex flex-wrap items-end gap-3">
          <label className="min-w-0 flex-1 basis-64 space-y-1 text-sm font-semibold">
            Canal de suporte
            <input className={field} placeholder="WhatsApp ou e-mail de atendimento" maxLength={200} required
              value={channel} onChange={(event) => setChannel(event.target.value)} disabled={!channelReady || saving !== null} />
          </label>
          <button className="fast-btn-secondary rounded-full px-5 py-2.5 text-sm font-bold disabled:opacity-50"
            disabled={!channelReady || !channel.trim() || saving !== null}>Salvar canal</button>
        </form>

        <form onSubmit={addIncident} className="grid gap-3 border-t border-[#D9E5F7] pt-5 sm:grid-cols-3">
          <label className="space-y-1 text-sm font-semibold">Data
            <input className={field} type="date" name="date" defaultValue={todayInBahia()} required />
          </label>
          <label className="space-y-1 text-sm font-semibold">Campanha
            <input className={field} name="campaign" maxLength={160} required />
          </label>
          <label className="space-y-1 text-sm font-semibold">Tipo
            <select className={field} name="category" required>
              {Object.entries(categories).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
          <label className="space-y-1 text-sm font-semibold sm:col-span-3">Descrição
            <textarea className={field} name="description" rows={2} maxLength={1000} required
              placeholder="Descreva o ocorrido sem incluir dados pessoais do comprador." />
          </label>
          <div className="sm:col-span-3">
            <button className={button} disabled={incidents === null || saving !== null}>Registrar ocorrência</button>
          </div>
        </form>
        {feedback && <p role={feedback.error ? 'alert' : 'status'} className={feedback.error ? 'text-sm text-[#BE123C]' : 'text-sm text-[#047857]'}>{feedback.message}</p>}

        {sortedIncidents === null ? !readError && <p role="status" className="text-sm text-[#526480]">Carregando ocorrências…</p>
          : sortedIncidents.length === 0 ? <p className="text-sm text-[#526480]">Nenhuma ocorrência registrada.</p>
          : <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-left text-sm">
                <caption className="sr-only">Registro diário de ocorrências do lançamento</caption>
                <thead className="border-b border-[#D9E5F7] text-[#526480]">
                  <tr>{['Data', 'Campanha', 'Tipo', 'Descrição', 'Situação'].map((heading) =>
                    <th key={heading} scope="col" className="px-3 py-2">{heading}</th>)}</tr>
                </thead>
                <tbody>
                  {sortedIncidents.map((entry) => (
                    <tr key={entry.id} className="border-b border-[#D9E5F7] align-top">
                      <td className="whitespace-nowrap px-3 py-3"><time dateTime={entry.date}>{entry.date.split('-').reverse().join('/')}</time></td>
                      <td className="max-w-44 break-words px-3 py-3 font-semibold">{entry.campaign}</td>
                      <td className="px-3 py-3">
                        {categories[entry.category]}
                        <span className="block text-xs text-[#526480]">
                          {entry.source === 'automatic' ? `Automática · ${entry.eventCount ?? 1} ${entry.eventCount === 1 ? 'falha' : 'falhas'}` : 'Suporte'}
                        </span>
                      </td>
                      <td className="max-w-80 whitespace-pre-wrap break-words px-3 py-3">{entry.description}</td>
                      <td className="px-3 py-3">
                        <select className={field} aria-label={'Situação da ocorrência em ' + entry.campaign} value={entry.status}
                          disabled={saving !== null} onChange={(event) => {
                            const status = event.target.value as Status;
                            void save(entry.id, () => updateDoc(doc(incidentCollection, entry.id), { status }), 'Situação atualizada.');
                          }}>
                          {Object.entries(statuses).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                        </select>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>}
      </div>
    </section>
  );
}
