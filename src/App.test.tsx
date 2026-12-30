import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from './App';
import { accent, speak } from './engine/client';
import type { Segment } from './engine/types';

vi.mock('./engine/client', () => ({ accent: vi.fn(), speak: vi.fn() }));

const namo = (form: string, unsure: boolean) => ({
  word: 'namo',
  form,
  likely: [
    { form: 'namõ', prob: 0.7, note: 'namo, prieveiksmis' },
    { form: 'nãmo', prob: 0.3, note: 'namas, daiktavardis vns. kilm.' },
  ],
  others: ['námo'],
  unsure,
});
const segments: Segment[] = [namo('namõ', true), ' ir ', namo('namõ', false), '.'];

async function accented() {
  const user = userEvent.setup();
  render(<App />);
  await user.click(screen.getByRole('button', { name: 'Sukirčiuoti' }));
  await screen.findByRole('heading', { name: '2. Kirčiai' });
  return user;
}
const text = () => document.querySelector('.accented')!.textContent;

describe('App', () => {
  beforeEach(() => {
    vi.mocked(accent).mockReset().mockResolvedValue({ segments, device: 'GPU' });
    vi.mocked(speak).mockReset().mockResolvedValue(new Float32Array(10));
    URL.createObjectURL = vi.fn(() => 'blob:sound');
    URL.revokeObjectURL = vi.fn();
  });

  it('accents, lets the user pick another stress, and speaks the corrected text', async () => {
    const user = await accented();
    await user.click(screen.getAllByRole('button', { name: 'namõ' })[0]);
    await user.click(screen.getByRole('button', { name: /^nãmo/ }));
    expect(text()).toBe('nãmo ir namõ.');
    await user.click(screen.getByRole('button', { name: 'Įgarsinti' }));
    expect(speak).toHaveBeenCalledWith('nãmo ir namõ.', 1, expect.any(Function));
    expect(await screen.findByRole('link', { name: 'Atsisiųsti WAV' })).toHaveAttribute('href', 'blob:sound');
  });

  it('can change every same word, or remove the stress', async () => {
    const user = await accented();
    await user.click(screen.getByRole('button', { name: 'Rodyti abejotiną' }));
    const panel = screen.getByRole('region', { name: 'Žodžio „namo“ kirtis' });
    await user.click(within(panel).getByRole('checkbox'));
    await user.click(within(panel).getByRole('button', { name: 'námo' }));
    expect(text()).toBe('námo ir námo.');
    await user.click(within(panel).getByRole('button', { name: 'be kirčio' }));
    expect(text()).toBe('namo ir namo.');
  });

  it('keeps corrections after a reload', async () => {
    const user = await accented();
    await user.click(screen.getAllByRole('button', { name: 'namõ' })[1]);
    await user.click(screen.getByRole('button', { name: /^nãmo/ }));
    document.body.innerHTML = '';
    render(<App />);
    expect(text()).toBe('namõ ir nãmo.');
  });

  it('shows an error and allows another try', async () => {
    vi.mocked(accent).mockRejectedValueOnce(new Error('nėra ryšio'));
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole('button', { name: 'Sukirčiuoti' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('nėra ryšio');
    expect(screen.getByRole('button', { name: 'Sukirčiuoti' })).toBeEnabled();
  });

  it('warns about digits', async () => {
    const user = userEvent.setup();
    render(<App />);
    expect(screen.queryByText(/Skaičius geriau/)).toBeNull();
    await user.type(screen.getByRole('textbox'), ' 25');
    expect(screen.getByText(/Skaičius geriau/)).toBeInTheDocument();
  });
});
