// =====================================================================
// CONFIGURAÇÕES DO SISTEMA
// Aqui você pode ajustar nomes, listas e os textos das declarações.
// A chave abaixo é a chave PÚBLICA (publishable) do Supabase: pode ficar
// no site. Nunca coloque aqui a chave "secret" ou "service_role".
// =====================================================================
window.APP_CONFIG = {
  SUPABASE_URL: "https://pykzbbiyclyosrepggmg.supabase.co",
  SUPABASE_KEY: "sb_publishable_5zHdm_J2VctuOPQaUKAO_A_kMsa83Sw",

  // Identificação da escola (aparece no topo da ficha impressa)
  ESCOLA_NOME: "Escola Cidadã Integral Estadual de Ensino Médio Maria Lídia Rangel",
  ESCOLA_CURTO: "ECIEEM Maria Lídia Rangel",
  CIDADE: "Tenório – PB",

  // Logos do cabeçalho da ficha impressa (arquivos na mesma pasta do site).
  // Esquerda: Governo da Paraíba / Secretaria de Educação. Direita: logo da escola.
  // Deixe "" para não mostrar.
  LOGO_ESQUERDA: "logo-governo.png",
  LOGO_CENTRO: "logo-6gre.jpg",   // 6ª Gerência Regional de Educação
  LOGO_DIREITA: "logo-escola.png",

  // Valores que já vêm preenchidos em um novo cadastro (podem ser alterados na tela)
  UF_PADRAO: "PB",
  MUNICIPIO_PADRAO: "Tenório",

  // Sítios/comunidades da zona rural (lista inicial; novos sítios são adicionados pelo botão "+" no cadastro)
  SITIOS_PADRAO: [
    "Barra do Riacho", "Tenório de Baixo", "Várzea do Cariri", "Ponta da Serra", "Serrinha",
    "Areias", "Cachoeirinha", "Lagoa", "Gruta", "Catolé"
  ],

  // Listas de opções
  SERIES: ["1ª série", "2ª série", "3ª série", "Ciclo V", "Ciclo VI"],
  TURNOS: ["Integral", "Noturno"],
  TURMAS_NOMES: ["A", "B", "Ciclo V", "Ciclo VI"],
  RACAS: ["Branca", "Preta", "Parda", "Amarela", "Indígena", "Não declarada"],

  // ---------------- Declaração e autorização (final da ficha) ----------------
  // Você pode trocar os textos. Use {{RESPONSAVEL}}, {{CPF}}, {{ESTUDANTE}}.
  DECLARACAO_TITULO: "DECLARAÇÃO E AUTORIZAÇÃO",
  DECLARACAO_ABERTURA:
    "Eu, {{RESPONSAVEL}}, portador(a) do CPF nº {{CPF}}, responsável legal pelo(a) estudante {{ESTUDANTE}}, declaro, para os devidos fins, que:",
  // Usada quando o próprio estudante (maior de idade) assina
  DECLARACAO_ABERTURA_PROPRIO:
    "Eu, {{RESPONSAVEL}}, portador(a) do CPF nº {{CPF}}, estudante maior de idade, declaro, para os devidos fins, que:",
  DECLARACAO_ITENS: [
    "as informações prestadas nesta ficha de matrícula são verdadeiras, e assumo a responsabilidade por elas;",
    "conheço e aceito as normas estabelecidas no Regimento Interno da ECIEEM Maria Lídia Rangel;",
    "Autorizo o uso da imagem e da voz do(a) estudante, captadas em atividades escolares, exclusivamente para fins pedagógicos e institucionais, sem fins lucrativos."
  ],

  // ---------------- Declaração de pendência de documentos ----------------
  // Gerada automaticamente quando falta algum documento.
  // Além dos de cima, pode usar {{TURMA}} e {{ANO}}.
  PENDENCIA_TITULO: "DECLARAÇÃO DE PENDÊNCIA DE DOCUMENTOS",
  PENDENCIA_ABERTURA:
    "Eu, {{RESPONSAVEL}}, portador(a) do CPF nº {{CPF}}, responsável legal pelo(a) estudante {{ESTUDANTE}}, matriculado(a) em {{TURMA}} no ano letivo de {{ANO}}, declaro estar ciente de que, no ato da matrícula, não foram entregues os seguintes documentos:",
  PENDENCIA_ABERTURA_PROPRIO:
    "Eu, {{RESPONSAVEL}}, portador(a) do CPF nº {{CPF}}, estudante maior de idade, matriculado(a) em {{TURMA}} no ano letivo de {{ANO}}, declaro estar ciente de que, no ato da matrícula, não foram entregues os seguintes documentos:",
  PENDENCIA_FECHAMENTO:
    "Declaro estar ciente de que a falta desses documentos implica, futuramente, o não recebimento do histórico escolar e/ou do diploma, e que a escola não tem qualquer responsabilidade sobre tal."
};
