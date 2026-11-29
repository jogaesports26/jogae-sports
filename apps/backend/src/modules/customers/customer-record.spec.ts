import { ensureCustomer, normalizePhone } from './customer-record';

describe('ficha do cliente', () => {
  const tx = { $queryRaw: jest.fn().mockResolvedValue([{ id: 'c1' }]) };
  const run = (phone: string, name?: string) =>
    ensureCustomer(tx as never, { organizationId: 'org-1', phone, name });

  beforeEach(() => tx.$queryRaw.mockClear());

  it('usa o telefone só com dígitos', () => {
    expect(normalizePhone('(85) 99999-0000')).toBe('85999990000');
  });

  it('abre a ficha com o telefone normalizado e o nome sem sobras', async () => {
    await expect(run('(85) 99999-0000', '  Ana  ')).resolves.toBe('c1');
    expect(tx.$queryRaw.mock.calls[0].slice(1)).toEqual([
      'org-1',
      '85999990000',
      'Ana',
      null,
    ]);
  });

  it('nome em branco não é gravado', async () => {
    await run('85999990000', '   ');
    expect(tx.$queryRaw.mock.calls[0][3]).toBeNull();
  });

  it('sem dígito nenhum, a reserva fica sem ficha', async () => {
    await expect(run('sem telefone')).resolves.toBeUndefined();
    expect(tx.$queryRaw).not.toHaveBeenCalled();
  });
});
