// BASE DE FATOS ESTÁVEIS (respostas instantâneas, sem IA e sem internet).
// País|preposição|capital|continente|moeda   (AmS, AmN, AmC, EU, AS, AF, OC)
export const PAISES = `
Argentina|da|Buenos Aires|AmS|peso argentino
Bolívia|da|Sucre (o governo fica em La Paz)|AmS|boliviano
Brasil|do|Brasília|AmS|real
Chile|do|Santiago|AmS|peso chileno
Colômbia|da|Bogotá|AmS|peso colombiano
Equador|do|Quito|AmS|dólar americano
Guiana|da|Georgetown|AmS|dólar guianense
Paraguai|do|Assunção|AmS|guarani
Peru|do|Lima|AmS|sol
Suriname|do|Paramaribo|AmS|dólar surinamês
Uruguai|do|Montevidéu|AmS|peso uruguaio
Venezuela|da|Caracas|AmS|bolívar
Canadá|do|Ottawa|AmN|dólar canadense
Estados Unidos|dos|Washington|AmN|dólar americano
México|do|Cidade do México|AmN|peso mexicano
Belize|de|Belmopan|AmC|dólar de Belize
Costa Rica|da|San José|AmC|colón
El Salvador|de|San Salvador|AmC|dólar americano
Guatemala|da|Cidade da Guatemala|AmC|quetzal
Honduras|de|Tegucigalpa|AmC|lempira
Nicarágua|da|Manágua|AmC|córdoba
Panamá|do|Cidade do Panamá|AmC|balboa, junto com o dólar americano
Cuba|de|Havana|AmC|peso cubano
Haiti|do|Porto Príncipe|AmC|gourde
República Dominicana|da|Santo Domingo|AmC|peso dominicano
Jamaica|da|Kingston|AmC|dólar jamaicano
Bahamas|das|Nassau|AmC|dólar bahamense
Barbados|de|Bridgetown|AmC|dólar de Barbados
Trinidad e Tobago|de|Port of Spain|AmC|dólar de Trinidad e Tobago
Granada|de|Saint George's|AmC|dólar do Caribe Oriental
Santa Lúcia|de|Castries|AmC|dólar do Caribe Oriental
Dominica|da|Roseau|AmC|dólar do Caribe Oriental
São Vicente e Granadinas|de|Kingstown|AmC|dólar do Caribe Oriental
Antígua e Barbuda|de|Saint John's|AmC|dólar do Caribe Oriental
São Cristóvão e Névis|de|Basseterre|AmC|dólar do Caribe Oriental
Albânia|da|Tirana|EU|lek
Alemanha|da|Berlim|EU|euro
Andorra|de|Andorra-a-Velha|EU|euro
Áustria|da|Viena|EU|euro
Bélgica|da|Bruxelas|EU|euro
Bielorrússia|da|Minsk|EU|rublo bielorrusso
Bósnia e Herzegovina|da|Sarajevo|EU|marco conversível
Bulgária|da|Sófia|EU|euro
Croácia|da|Zagreb|EU|euro
Chipre|do|Nicósia|EU|euro
Dinamarca|da|Copenhague|EU|coroa dinamarquesa
Eslováquia|da|Bratislava|EU|euro
Eslovênia|da|Liubliana|EU|euro
Espanha|da|Madri|EU|euro
Estônia|da|Tallinn|EU|euro
Finlândia|da|Helsinque|EU|euro
França|da|Paris|EU|euro
Grécia|da|Atenas|EU|euro
Hungria|da|Budapeste|EU|florim
Irlanda|da|Dublin|EU|euro
Islândia|da|Reykjavík|EU|coroa islandesa
Itália|da|Roma|EU|euro
Letônia|da|Riga|EU|euro
Liechtenstein|de|Vaduz|EU|franco suíço
Lituânia|da|Vilnius|EU|euro
Luxemburgo|de|Luxemburgo|EU|euro
Macedônia do Norte|da|Escópia|EU|dinar macedônio
Malta|de|Valeta|EU|euro
Moldávia|da|Chisinau|EU|leu moldávio
Mônaco|de|Mônaco|EU|euro
Montenegro|de|Podgorica|EU|euro
Noruega|da|Oslo|EU|coroa norueguesa
Países Baixos|dos|Amsterdã|EU|euro
Polônia|da|Varsóvia|EU|zloty
Portugal|de|Lisboa|EU|euro
Reino Unido|do|Londres|EU|libra esterlina
Inglaterra|da|Londres|EU|libra esterlina
Escócia|da|Edimburgo|EU|libra esterlina
País de Gales|do|Cardiff|EU|libra esterlina
República Tcheca|da|Praga|EU|coroa tcheca
Romênia|da|Bucareste|EU|leu romeno
Rússia|da|Moscou|EU|rublo
San Marino|de|San Marino|EU|euro
Sérvia|da|Belgrado|EU|dinar sérvio
Suécia|da|Estocolmo|EU|coroa sueca
Suíça|da|Berna|EU|franco suíço
Ucrânia|da|Kiev|EU|grívnia
Vaticano|do|Cidade do Vaticano|EU|euro
Afeganistão|do|Cabul|AS|afegane
Arábia Saudita|da|Riad|AS|rial saudita
Armênia|da|Erevã|AS|dram
Azerbaijão|do|Baku|AS|manat azeri
Bahrein|do|Manama|AS|dinar bareinita
Bangladesh|de|Daca|AS|taka
Butão|do|Thimphu|AS|ngultrum
Brunei|de|Bandar Seri Begawan|AS|dólar de Brunei
Camboja|do|Phnom Penh|AS|riel
Cazaquistão|do|Astana|AS|tenge
Catar|do|Doha|AS|rial catariano
China|da|Pequim|AS|yuan
Coreia do Norte|da|Pyongyang|AS|won norte-coreano
Coreia do Sul|da|Seul|AS|won
Emirados Árabes Unidos|dos|Abu Dhabi|AS|dirham
Filipinas|das|Manila|AS|peso filipino
Geórgia|da|Tbilisi|AS|lari
Iêmen|do|Sanaa|AS|rial iemenita
Índia|da|Nova Délhi|AS|rupia indiana
Indonésia|da|Jacarta|AS|rupia indonésia
Irã|do|Teerã|AS|rial iraniano
Iraque|do|Bagdá|AS|dinar iraquiano
Israel|de|Jerusalém, embora poucos países reconheçam|AS|shekel
Japão|do|Tóquio|AS|iene
Jordânia|da|Amã|AS|dinar jordaniano
Kuwait|do|Cidade do Kuwait|AS|dinar kuwaitiano
Laos|do|Vientiane|AS|kip
Líbano|do|Beirute|AS|libra libanesa
Malásia|da|Kuala Lumpur|AS|ringgit
Maldivas|das|Malé|AS|rufiyaa
Mianmar|de|Naypyidaw|AS|kyat
Mongólia|da|Ulan Bator|AS|tugrik
Nepal|do|Katmandu|AS|rupia nepalesa
Omã|de|Mascate|AS|rial omanense
Paquistão|do|Islamabad|AS|rupia paquistanesa
Quirguistão|do|Bisqueque|AS|som
Singapura|de|Singapura|AS|dólar de Singapura
Síria|da|Damasco|AS|libra síria
Sri Lanka|do|Sri Jayawardenepura Kotte (Colombo é a capital comercial)|AS|rupia do Sri Lanka
Tailândia|da|Bangkok|AS|baht
Tadjiquistão|do|Duchambé|AS|somoni
Timor-Leste|do|Díli|AS|dólar americano
Turcomenistão|do|Asgabate|AS|manat
Turquia|da|Ancara|AS|lira turca
Uzbequistão|do|Tashkent|AS|som uzbeque
Vietnã|do|Hanói|AS|dong
Taiwan|de|Taipé|AS|dólar taiwanês
África do Sul|da|Pretória (capital administrativa)|AF|rand
Angola|de|Luanda|AF|kwanza
Argélia|da|Argel|AF|dinar argelino
Benin|do|Porto Novo|AF|franco CFA
Botsuana|de|Gaborone|AF|pula
Burkina Faso|de|Uagadugu|AF|franco CFA
Burundi|do|Gitega|AF|franco burundês
Cabo Verde|de|Praia|AF|escudo cabo-verdiano
Camarões|de|Iaundé|AF|franco CFA
Chade|do|N'Djamena|AF|franco CFA
Comores|de|Moroni|AF|franco comoriano
República do Congo|da|Brazzaville|AF|franco CFA
República Democrática do Congo|da|Kinshasa|AF|franco congolês
Costa do Marfim|da|Yamoussoukro|AF|franco CFA
Djibuti|de|Djibuti|AF|franco djibutiano
Egito|do|Cairo|AF|libra egípcia
Eritreia|da|Asmara|AF|nakfa
Essuatíni|de|Mbabane|AF|lilangeni
Etiópia|da|Adis Abeba|AF|birr
Gabão|do|Libreville|AF|franco CFA
Gâmbia|da|Banjul|AF|dalasi
Gana|de|Acra|AF|cedi
Guiné|da|Conacri|AF|franco guineano
Guiné-Bissau|da|Bissau|AF|franco CFA
Guiné Equatorial|da|Malabo|AF|franco CFA
Lesoto|do|Maseru|AF|loti
Libéria|da|Monróvia|AF|dólar liberiano
Líbia|da|Trípoli|AF|dinar líbio
Madagascar|de|Antananarivo|AF|ariary
Malawi|do|Lilongwe|AF|kwacha
Mali|do|Bamako|AF|franco CFA
Marrocos|do|Rabat|AF|dirham marroquino
Ilhas Maurício|das|Port Louis|AF|rupia mauriciana
Mauritânia|da|Nouakchott|AF|ouguiya
Moçambique|de|Maputo|AF|metical
Namíbia|da|Windhoek|AF|dólar namibiano
Níger|do|Niamey|AF|franco CFA
Nigéria|da|Abuja|AF|naira
Quênia|do|Nairóbi|AF|xelim queniano
Ruanda|de|Kigali|AF|franco ruandês
São Tomé e Príncipe|de|São Tomé|AF|dobra
Senegal|do|Dacar|AF|franco CFA
Serra Leoa|de|Freetown|AF|leone
Seicheles|de|Victoria|AF|rupia seichelense
Somália|da|Mogadíscio|AF|xelim somali
Sudão|do|Cartum|AF|libra sudanesa
Sudão do Sul|do|Juba|AF|libra sul-sudanesa
Tanzânia|da|Dodoma|AF|xelim tanzaniano
Togo|do|Lomé|AF|franco CFA
Tunísia|da|Túnis|AF|dinar tunisiano
Uganda|de|Kampala|AF|xelim ugandense
Zâmbia|da|Lusaka|AF|kwacha zambiano
Zimbábue|do|Harare|AF|ouro do Zimbábue
República Centro-Africana|da|Bangui|AF|franco CFA
Austrália|da|Camberra|OC|dólar australiano
Nova Zelândia|da|Wellington|OC|dólar neozelandês
Fiji|de|Suva|OC|dólar fijiano
Papua-Nova Guiné|de|Port Moresby|OC|kina
Samoa|de|Apia|OC|tala
Tonga|de|Nukualofa|OC|paanga
Vanuatu|de|Port Vila|OC|vatu
Ilhas Salomão|das|Honiara|OC|dólar das Ilhas Salomão
Kiribati|de|Tarawa|OC|dólar australiano
Micronésia|da|Palikir|OC|dólar americano
Ilhas Marshall|das|Majuro|OC|dólar americano
Palau|de|Ngerulmud|OC|dólar americano
Tuvalu|de|Funafuti|OC|dólar australiano
`;
// Outros nomes pelos quais o país é chamado
export const APELIDOS = {
  "eua": "Estados Unidos", "usa": "Estados Unidos", "estados unidos da america": "Estados Unidos", "america": "Estados Unidos",
  "holanda": "Países Baixos", "tchequia": "República Tcheca", "republica checa": "República Tcheca",
  "congo": "República do Congo", "mauricio": "Ilhas Maurício", "suazilandia": "Essuatíni", "birmania": "Mianmar",
  "coreia": "Coreia do Sul", "gra bretanha": "Reino Unido", "russia": "Rússia", "macedonia": "Macedônia do Norte",
  "emirados": "Emirados Árabes Unidos", "dubai": "Emirados Árabes Unidos", "vietna": "Vietnã", "vietnam": "Vietnã",
};
export const CONTINENTES = { AmS: "na América do Sul", AmN: "na América do Norte", AmC: "na América Central e Caribe",
  EU: "na Europa", AS: "na Ásia", AF: "na África", OC: "na Oceania" };

// Sigla|estado|preposição|capital|região
export const ESTADOS = `
AC|Acre|do|Rio Branco|Norte
AL|Alagoas|de|Maceió|Nordeste
AP|Amapá|do|Macapá|Norte
AM|Amazonas|do|Manaus|Norte
BA|Bahia|da|Salvador|Nordeste
CE|Ceará|do|Fortaleza|Nordeste
DF|Distrito Federal|do|Brasília|Centro-Oeste
ES|Espírito Santo|do|Vitória|Sudeste
GO|Goiás|de|Goiânia|Centro-Oeste
MA|Maranhão|do|São Luís|Nordeste
MT|Mato Grosso|do|Cuiabá|Centro-Oeste
MS|Mato Grosso do Sul|do|Campo Grande|Centro-Oeste
MG|Minas Gerais|de|Belo Horizonte|Sudeste
PA|Pará|do|Belém|Norte
PB|Paraíba|da|João Pessoa|Nordeste
PR|Paraná|do|Curitiba|Sul
PE|Pernambuco|de|Recife|Nordeste
PI|Piauí|do|Teresina|Nordeste
RJ|Rio de Janeiro|do|Rio de Janeiro|Sudeste
RN|Rio Grande do Norte|do|Natal|Nordeste
RS|Rio Grande do Sul|do|Porto Alegre|Sul
RO|Rondônia|de|Porto Velho|Norte
RR|Roraima|de|Boa Vista|Norte
SC|Santa Catarina|de|Florianópolis|Sul
SP|São Paulo|de|São Paulo|Sudeste
SE|Sergipe|de|Aracaju|Nordeste
TO|Tocantins|do|Palmas|Norte
`;

// Campeões da Copa do Mundo masculina (a de 2026 fica para a pesquisa na web)
export const COPAS = { 1930: "Uruguai", 1934: "Itália", 1938: "Itália", 1950: "Uruguai", 1954: "Alemanha Ocidental",
  1958: "Brasil", 1962: "Brasil", 1966: "Inglaterra", 1970: "Brasil", 1974: "Alemanha Ocidental", 1978: "Argentina",
  1982: "Itália", 1986: "Argentina", 1990: "Alemanha Ocidental", 1994: "Brasil", 1998: "França", 2002: "Brasil",
  2006: "Itália", 2010: "Espanha", 2014: "Alemanha", 2018: "França", 2022: "Argentina" };

// Datas da história do Brasil: [palavras que precisam aparecer, resposta]
export const HISTORIA = [
  [["independencia", "brasil"], "A independência do Brasil foi em 7 de setembro de 1822"],
  [["proclamacao", "republica"], "A República foi proclamada em 15 de novembro de 1889"],
  [["abolicao"], "A abolição da escravatura, pela Lei Áurea, foi em 13 de maio de 1888"],
  [["lei aurea"], "A Lei Áurea foi assinada em 13 de maio de 1888"],
  [["descobr", "brasil"], "Os portugueses chegaram ao Brasil em 22 de abril de 1500"],
  [["revolucao farroupilha"], "A Revolução Farroupilha foi de 1835 a 1845"],
  [["guerra dos farrapos"], "A Guerra dos Farrapos foi de 1835 a 1845"],
  [["fundacao", "brasilia"], "Brasília foi inaugurada em 21 de abril de 1960"],
  [["inaugur", "brasilia"], "Brasília foi inaugurada em 21 de abril de 1960"],
  [["golpe", "1964"], "O golpe militar foi em 31 de março e 1º de abril de 1964"],
  [["constituicao", "atual"], "A Constituição atual do Brasil é de 5 de outubro de 1988"],
  [["primeira guerra"], "A Primeira Guerra Mundial foi de 1914 a 1918"],
  [["segunda guerra"], "A Segunda Guerra Mundial foi de 1939 a 1945"],
  [["queda", "muro de berlim"], "O Muro de Berlim caiu em 9 de novembro de 1989"],
  [["homem", "lua"], "O homem pisou na Lua em 20 de julho de 1969, com a Apollo 11"],
];
