# Fase 00 · Treinamento básico (VR)

Sétimo treinamento do portal XPTO VR e o primeiro a fazer: um pátio de instrução fictício, de dia, no Rio de Janeiro.
Em 10 estações o aluno aprende os controles e as interações usados nas fases 01 a 06. Cada estação explica, pede a ação
e só avança quando o aluno consegue. Nada desconta pontos.

No ar: https://fase00vr.vercel.app

1. Olhar ao redor · 2. Andar e girar · 3. Marcadores · 4. Conversar com o instrutor · 5. Menu, rádio e checklist ·
6. Porta e objeto · 7. Lanterna · 8. Arma no estande, com as armas do policial da Favela: pistola, fuzil em rajada, fuzil de precisão com luneta e granada de efeito moral (sacar, mirar, atirar só em ameaça, recarregar, trocar de arma, guardar) ·
9. Ordem verbal antes de qualquer força · 10. Conclusão ("Pronto para as fases", com o tempo e o link da Fase 01)

As instruções mudam conforme o aparelho: Quest, computador ou celular.

## Pastas

- `01_Cena_Render_Cycles/fase00.py` — gera a cena (Blender 5.2). `aplicar_texturas_cc0.py` põe as texturas.
- `02_Cena_VR_Otimizada/otimizar_para_vr.py` — junta as peças e gera a colisão.
- `04_ThreeJS/pipeline_threejs.py` — assa a luz (Cycles) e exporta `web/cena.glb` e `web/cena.json`.
- `04_ThreeJS/web/` — o site: `index.html`, `treinamento.js` (as 10 estações), `treinamento/cenario_fase00.json`,
  `audio.js`, `monitor.js` (monitoramento pelo instrutor, só com `?monitor=1` ou `?espectador=1`).
- `07_Personagens/converter_personagens.py` — converte os dois instrutores (Rocketbox).

## Atualizar tudo

```
powershell -ExecutionPolicy Bypass -File atualizar_tudo.ps1 alta
```

Depois de mudar só o site, rode `carimbar_versao.py` antes de enviar ao GitHub (o Quest nunca fica com versão antiga).

## Testar no computador

Rode `04_ThreeJS/web/iniciar_servidor.bat` e abra o endereço que ele mostrar.
