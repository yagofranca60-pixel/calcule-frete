# Calcule Frete

Calculadora de entregas e corridas particulares no Brasil. Informe destino e partida por CEP, confira os endereços e ajuste os custos do veículo para estimar quanto cobrar pela ida e pela volta.

![Exemplo de cálculo entre a Avenida Paulista e a Praça da Sé](preview.png)

## Como executar

Com Python 3.10 ou superior, abra o terminal na pasta do projeto e execute

```sh
python -m pip install -r requirements.txt
python server.py
```

Abra [o aplicativo local](http://127.0.0.1:8765). O servidor Python consulta preços e rotas. A interface usa HTML, CSS e JavaScript. As consultas automáticas precisam de internet.

## Como o preço é calculado

1. Some as distâncias de ida e volta, calculadas separadamente.
2. Divida os quilômetros pelo consumo em km/L e multiplique pelo preço do litro.
3. Adicione o desgaste por km, a remuneração pelas horas de viagem e espera e os extras da viagem inteira, como pedágios.
4. Aplique o acréscimo percentual sobre essa soma.

Por exemplo, 50 km a 10 km/L com combustível a R$ 6/L custam R$ 30. Com R$ 10 de desgaste, uma hora a R$ 30 e acréscimo de 15%, a sugestão fica em **R$ 80,50**.

Os parâmetros iniciais são exemplos. Trocar veículo ou combustível carrega novos parâmetros de consumo e desgaste. Confira a compatibilidade com o veículo e ajuste os valores antes de calcular. A estimativa usa tempo e distâncias sem arredondamento intermediário.

## Dados e limites

- O [ViaCEP](https://viacep.com.br/) e a [BrasilAPI](https://brasilapi.com.br/) recebem o CEP. A localização usa as ruas, pois CEPs diferentes podem compartilhar coordenadas genéricas. Após o primeiro cálculo, alterar um CEP com os dois endereços preenchidos pela consulta recalcula a viagem automaticamente. Os campos são editáveis. Informe o número para melhorar a localização.
- O servidor verifica a [planilha semanal nacional da ANP](https://www.gov.br/anp/pt-br/assuntos/precos-e-defesa-da-concorrencia/precos/precos-revenda-e-de-distribuicao-combustiveis/shlp/semanal/) no primeiro acesso e após 24 horas de cache. Usa a semana completa mais recente com gasolina comum, etanol, diesel comum e S10. Confira a data exibida. Se a atualização falhar, use a referência salva ou informe o preço local.
- Na busca por endereço, o [Nominatim](https://operations.osmfoundation.org/policies/nominatim/) recebe os endereços e o [OSRM](https://project-osrm.org/) recebe as coordenadas. Dados © [OpenStreetMap](https://www.openstreetmap.org/copyright). Os resultados podem ser aproximados. Confira os pontos exibidos e evite enviar endereços confidenciais. Se o servidor local falhar, o navegador tenta a consulta diretamente.
- A rota considera carro, sem trânsito ao vivo ou restrições específicas para outros veículos. O aplicativo calcula ida e volta automaticamente e tenta um segundo servidor de rotas quando necessário. Se nenhum serviço responder, confira os endereços e tente novamente.
- Projeto para uso local e ocasional. O servidor limita as consultas de mapas e mantém respostas em memória. Para uso em escala, configure serviços de mapas dedicados e uma infraestrutura de produção.

## Testes

Com as dependências instaladas e Node.js 20 ou superior, execute

```sh
python -m unittest
node --test
```
