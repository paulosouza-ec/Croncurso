"""Modelos de domínio e schemas Pydantic para validação e Gemini Structured Outputs."""

from datetime import date, datetime
from typing import Literal
from pydantic import BaseModel, Field

EsferaType = Literal["federal", "estadual", "municipal", "distrital"]
StatusConcursoType = Literal[
    "novo",
    "aberto",
    "retificado",
    "em_andamento",
    "encerrado",
    "suspenso",
    "cancelado",
]
EscolaridadeType = Literal["fundamental", "medio", "tecnico", "superior"]


class RawEditalItem(BaseModel):
    """Item bruto coletado por um ScraperAdapter antes da extração com IA."""

    source_name: str
    source_url: str
    pdf_url: str | None = None
    titulo: str
    orgao_hint: str | None = None
    uf_hint: str | None = None
    banca_hint: str | None = None
    raw_summary: str = ""
    published_at: str | None = None


class CargoExtracao(BaseModel):
    """Representa um cargo extraído do edital."""

    nome: str = Field(..., description="Nome do cargo ou especialidade")
    vagas: int | None = Field(default=None, description="Quantidade de vagas imediatas")
    escolaridade: EscolaridadeType | None = Field(
        default=None, description="Nível de escolaridade exigido"
    )
    remuneracao: float | None = Field(
        default=None, description="Salário base em reais (valor numérico)"
    )


class EditalStructuredOutput(BaseModel):
    """Schema exato enviado ao Gemini Structured Outputs."""

    orgao: str = Field(..., description="Nome oficial do órgão público")
    uf: str | None = Field(
        default=None,
        description="Sigla da UF com 2 letras (ex: SP, DF) ou BR para abrangência nacional",
    )
    esfera: EsferaType | None = Field(
        default=None, description="Esfera administrativa: federal, estadual, municipal ou distrital"
    )
    banca: str | None = Field(default=None, description="Nome da banca organizadora")
    status: StatusConcursoType = Field(
        default="aberto", description="Status atual do concurso"
    )
    cargos: list[CargoExtracao] = Field(
        default_factory=list, description="Lista dos principais cargos ofertados"
    )
    escolaridade: list[EscolaridadeType] = Field(
        default_factory=list, description="Níveis de escolaridade aceitos no edital"
    )
    remuneracao_min: float | None = Field(
        default=None, description="Menor remuneração encontrada em reais"
    )
    remuneracao_max: float | None = Field(
        default=None, description="Maior remuneração encontrada em reais"
    )
    remuneracao_texto: str | None = Field(
        default=None, description="Resumo textual da remuneração (ex: R$ 4.500 a R$ 12.000)"
    )
    vagas_totais: int | None = Field(
        default=None, description="Total de vagas imediatas somadas"
    )
    inscricao_inicio: date | None = Field(
        default=None, description="Data de início das inscrições (YYYY-MM-DD)"
    )
    inscricao_fim: date | None = Field(
        default=None, description="Data de término das inscrições (YYYY-MM-DD)"
    )
    data_prova: date | None = Field(
        default=None, description="Data prevista da prova objetiva (YYYY-MM-DD)"
    )
    resumo_ia: str = Field(
        ..., description="Resumo objetivo do edital em até 3 frases em português"
    )
    resumo_mudancas: str | None = Field(
        default=None,
        description="Caso seja uma retificação, descreve objetivamente o que mudou",
    )
    confianca_extracao: float = Field(
        ...,
        ge=0.0,
        le=1.0,
        description="Nível de confiança da extração entre 0.0 e 1.0",
    )


class RetificacaoDiffOutput(BaseModel):
    """Schema de resposta do Gemini para comparação semântica entre versões."""

    resumo_mudancas: str = Field(
        ..., description="Resumo claro das alterações entre a versão anterior e a atual"
    )
    campos_afetados: list[str] = Field(
        default_factory=list,
        description="Lista de campos impactados (ex: data_prova, inscricao_fim, vagas)",
    )
    impacto: Literal["alto", "medio", "baixo"] = Field(
        default="medio", description="Grau de impacto da retificação para o candidato"
    )


class ScraperRunRecord(BaseModel):
    """Registro de execução de um scraper para a tabela scraper_runs."""

    fonte_nome: str
    status: Literal["ok", "erro", "parcial"]
    itens_encontrados: int = 0
    novos: int = 0
    retificados: int = 0
    duplicados: int = 0
    erro_mensagem: str | None = None
    duracao_ms: int = 0
    started_at: datetime
    finished_at: datetime


class FonteScraping(BaseModel):
    """Configuração de uma fonte customizada cadastrada pelo usuário."""

    id: str | None = None
    nome: str
    url: str
    canonical_url: str | None = None
    tipo: Literal["auto", "seletor_css"] = "auto"
    css_card_selector: str | None = None
    css_link_selector: str | None = None
    css_titulo_selector: str | None = None
    css_resumo_selector: str | None = None
    css_uf_selector: str | None = None
    ativo: bool = True


class DiscoveredEditalLink(BaseModel):
    """Item descoberto por IA a partir de uma lista compacta de links HTML."""

    url: str = Field(..., description="URL exata do edital ou página do concurso")
    titulo: str = Field(..., description="Título do concurso")
    uf_hint: str | None = Field(default=None, description="Sigla da UF (2 letras) se explícita")
    resumo: str = Field(default="", description="Breve descrição visível no link/contexto")
    pdf_url: str | None = Field(default=None, description="URL de PDF se explicitamente listada")


class DiscoveredEditaisOutput(BaseModel):
    """Lista de editais identificados por Gemini em um portal genérico."""

    editais: list[DiscoveredEditalLink] = Field(default_factory=list)
