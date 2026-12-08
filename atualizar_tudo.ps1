# Fase 00 - regera tudo: cena -> texturas -> versao VR -> bake/three.js -> carimbo de versao
# Uso:  powershell -ExecutionPolicy Bypass -File atualizar_tudo.ps1 [rapido|alta]
param([string]$modo = "alta")
$ErrorActionPreference = "Stop"
$B = "C:\Program Files\Blender Foundation\Blender 5.2\blender.exe"
$R = $PSScriptRoot
& $B -b --python "$R\01_Cena_Render_Cycles\fase00.py"
& $B -b "$R\01_Cena_Render_Cycles\fase00.blend" --python "$R\01_Cena_Render_Cycles\aplicar_texturas_cc0.py"
& $B -b "$R\01_Cena_Render_Cycles\fase00.blend" --python "$R\02_Cena_VR_Otimizada\otimizar_para_vr.py"
& $B -b "$R\02_Cena_VR_Otimizada\fase00_VR.blend" --python "$R\04_ThreeJS\pipeline_threejs.py" -- $modo
& "C:\Program Files\Blender Foundation\Blender 5.2\5.2\python\bin\python.exe" "$R\carimbar_versao.py"
