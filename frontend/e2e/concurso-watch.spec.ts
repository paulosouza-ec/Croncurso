import { expect, test } from '@playwright/test';

test.describe('ConcursoWatch E2E Flow', () => {
  test('filtra concursos, abre timeline de retificação, cria perfil de alerta e verifica saúde das fontes', async ({
    page,
  }) => {
    await page.goto('/');

    // 1. Feed inicial carrega os cartões
    const cards = page.getByTestId('concurso-card');
    await expect(cards).toHaveCount(3);

    // 2. Filtro combinado por UF = SP
    await page.getByTestId('uf-select').selectOption('SP');
    await expect(cards).toHaveCount(1);
    await expect(cards.first()).toContainText('SEFAZ-SP');

    // 3. Limpar filtros e abrir timeline de retificações do TRF 2ª Região
    await page.getByRole('button', { name: 'Limpar filtros' }).click();
    await expect(cards).toHaveCount(3);

    await cards.first().getByTestId('open-timeline-btn').click();
    await expect(page.getByText('Histórico de Versões & Retificações')).toBeVisible();
    await expect(page.getByText('Versão 2')).toBeVisible();
    await expect(page.getByText('Prazo de inscrição prorrogado')).toBeVisible();

    // Fechar drawer
    await page.getByRole('button', { name: 'Fechar histórico' }).click();

    // 4. Aba Perfis de Alerta: criar novo alerta Telegram
    await page.getByTestId('tab-alertas').click();
    await page.getByTestId('alert-name-input').fill('Auditoria Fiscal E2E');
    await page.getByTestId('alert-chatid-input').fill('987654321');
    await page.getByTestId('alert-submit-btn').click();

    await expect(page.getByText('Auditoria Fiscal E2E')).toBeVisible();
    await expect(page.getByText('987654321')).toBeVisible();

    // 5. Aba Saúde das Fontes: verificar telemetria
    await page.getByTestId('tab-saude').click();
    await expect(page.getByText('portal_concursos_exemplo')).toBeVisible();
    await expect(page.getByText('ok').first()).toBeVisible();
  });
});
