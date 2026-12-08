"""
Fase 00 - Treinamento basico: cena base para Blender 5.x (gera fase00.blend do zero)

Patio de instrucao policial FICTICIO, de dia, no Rio de Janeiro: portao, patio, guarita, sala de instrucao com mesa
(radio, prancheta, lanterna) e deposito sem janelas, viatura estacionada e estande de tiro com 3 baias.
Sem logotipos e sem brasoes oficiais. Objetos I_* sao interativos; vazios P_* sao pontos usados pelo site.
As funcoes de geometria, materiais, viatura e arvore sao as mesmas do CIEP (que vieram do Cassino clandestino).

Uso:  blender -b --factory-startup --python fase00.py
Unidades em metros. X = leste, Y = para dentro (o portao fica em y = -3,5), Z = para cima.
"""
import bpy, bmesh, math, random, os
import numpy as np
from mathutils import Vector, Matrix

PI = math.pi
rnd = random.Random(2026)
try:
    AQUI = os.path.dirname(os.path.abspath(__file__))
except NameError:
    AQUI = os.path.join(os.path.expanduser("~"), "Downloads", "fase00vr", "01_Cena_Render_Cycles")

def say(m): print("[FASE00] " + m)

# ------------------------------------------------------------------ limpeza
for ob in list(bpy.data.objects):
    bpy.data.objects.remove(ob, do_unlink=True)
for c in list(bpy.data.collections):
    bpy.data.collections.remove(c)
scene = bpy.context.scene

def collection(name):
    c = bpy.data.collections.new(name); scene.collection.children.link(c); return c

# ------------------------------------------------------------------ materiais (mesmas funcoes do Cassino clandestino)
def hx(h): return tuple(int(h[i:i + 2], 16) / 255 for i in (1, 3, 5))
def lin(c): return tuple(x / 12.92 if x <= .04045 else ((x + .055) / 1.055) ** 2.4 for x in c)

def mat(name, color, rough=.8, metal=0., emit=None, forca=0., alpha=None):
    m = bpy.data.materials.new(name)
    b = m.node_tree.nodes.get("Principled BSDF")
    c = lin(hx(color))
    b.inputs["Base Color"].default_value = (*c, 1)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    if emit:
        b.inputs["Emission Color"].default_value = (*lin(hx(emit)), 1)
        b.inputs["Emission Strength"].default_value = forca
    if alpha is not None:
        b.inputs["Alpha"].default_value = alpha
        for attr, val in (("surface_render_method", "BLENDED"), ("blend_method", "BLEND")):
            try: setattr(m, attr, val)
            except Exception: pass
    m.diffuse_color = (*c, 1 if alpha is None else alpha)
    return m

def np_image(name, arr):
    h, w, _ = arr.shape
    rgba = np.ones((h, w, 4), dtype=np.float32); rgba[..., :3] = arr
    img = bpy.data.images.new(name, w, h, alpha=False)
    img.pixels.foreach_set(np.flipud(rgba).ravel()); img.pack()
    return img

def img_mat(name, img, tile_m, rough=.6):
    """Textura gerada, projetada em caixa (coordenadas do objeto, em metros)."""
    m = bpy.data.materials.new(name); nt = m.node_tree; b = nt.nodes.get("Principled BSDF")
    tex = nt.nodes.new("ShaderNodeTexImage"); tex.image = img
    tc = nt.nodes.new("ShaderNodeTexCoord"); mp = nt.nodes.new("ShaderNodeMapping")
    mp.inputs["Scale"].default_value = (1 / tile_m,) * 3
    tex.projection = "BOX"; tex.projection_blend = .1
    nt.links.new(tc.outputs["Object"], mp.inputs["Vector"]); nt.links.new(mp.outputs["Vector"], tex.inputs["Vector"])
    nt.links.new(tex.outputs["Color"], b.inputs["Base Color"])
    b.inputs["Roughness"].default_value = rough
    m.diffuse_color = (.5, .5, .5, 1)
    return m

def tela_mat(nome, img, forca=2.5):
    """Material com imagem e UV propria (prefixo Img_: o pipeline preserva a UV)."""
    m = bpy.data.materials.new("Img_" + nome); nt = m.node_tree; b = nt.nodes.get("Principled BSDF")
    t = nt.nodes.new("ShaderNodeTexImage"); t.image = img
    nt.links.new(t.outputs["Color"], b.inputs["Base Color"])
    if forca:
        nt.links.new(t.outputs["Color"], b.inputs["Emission Color"]); b.inputs["Emission Strength"].default_value = forca
    b.inputs["Roughness"].default_value = .4
    return m

# ------------------------------------------------------------------ geometria (mesmas funcoes do Cassino clandestino)
def finish(name, bm, loc, mats, col, parent=None, rot=(0, 0, 0), smooth=False, bevel=0.0, seg=2):
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    for p in me.polygons: p.use_smooth = smooth
    for m in (mats if isinstance(mats, (list, tuple)) else [mats]): me.materials.append(m)
    ob = bpy.data.objects.new(name, me); col.objects.link(ob)
    if parent: ob.parent = parent
    ob.location = loc; ob.rotation_euler = rot
    if bevel:
        b = ob.modifiers.new("Chanfro", "BEVEL"); b.width = bevel; b.segments = seg; b.limit_method = "ANGLE"
        for p in me.polygons: p.use_smooth = True
    return ob

def box(name, tam, pos, m, col, parent=None, rot=(0, 0, 0), bevel=0.0, seg=2):
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1); bmesh.ops.scale(bm, vec=Vector(tam), verts=bm.verts)
    return finish(name, bm, pos, m, col, parent, rot, bevel=bevel, seg=seg)

def cyl(name, r1, r2, h, pos, m, col, parent=None, rot=(0, 0, 0), seg=20):
    bm = bmesh.new(); bmesh.ops.create_cone(bm, cap_ends=True, segments=seg, radius1=r1, radius2=r2, depth=h)
    return finish(name, bm, pos, m, col, parent, rot, smooth=True)

def barra(name, a, b, r, m, col, parent=None, seg=10):
    a, b = Vector(a), Vector(b); d = b - a
    ob = cyl(name, r, r, d.length, (a + b) / 2, m, col, parent, seg=seg)
    ob.rotation_euler = Vector((0, 0, 1)).rotation_difference(d.normalized()).to_euler()
    return ob

def esfera(nome, r, pos, m, col, parent=None, sub=2, esc=(1, 1, 1)):
    bm = bmesh.new(); bmesh.ops.create_icosphere(bm, subdivisions=sub, radius=r); bmesh.ops.scale(bm, vec=Vector(esc), verts=bm.verts)
    return finish(nome, bm, pos, m, col, parent, smooth=True)

def malha(name, verts, faces, m, col, parent=None, pos=(0, 0, 0), smooth=False, idx=None):
    me = bpy.data.meshes.new(name); me.from_pydata(verts, [], faces)
    bm = bmesh.new(); bm.from_mesh(me); bpy.data.meshes.remove(me)
    if idx:
        bm.faces.ensure_lookup_table()
        for f, i in zip(bm.faces, idx): f.material_index = i
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return finish(name, bm, pos, m, col, parent, smooth=smooth)

def texto_malha(conteudo, tam, espaco=1.0):
    cu = bpy.data.curves.new("_txt", "FONT"); cu.body = conteudo; cu.size = tam; cu.align_x = "CENTER"; cu.align_y = "CENTER"
    cu.resolution_u = 8 if tam >= .12 else 2; cu.space_character = espaco      # letreiros grandes com curva lisa (o O do REFEITORIO saia em octogono)
    tmp = bpy.data.objects.new("_txt_tmp", cu); scene.collection.objects.link(tmp)
    bpy.context.view_layer.update()
    me = bpy.data.meshes.new_from_object(tmp.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    bpy.data.objects.remove(tmp, do_unlink=True); bpy.data.curves.remove(cu)
    return me

VIRADO = {"-y": (PI / 2, 0, 0), "+y": (PI / 2, 0, PI), "-x": (PI / 2, 0, -PI / 2), "+x": (PI / 2, 0, PI / 2), "cima": (0, 0, 0)}
def texto(name, conteudo, tam, pos, virado, m, col, parent=None, espaco=1.0):
    me = texto_malha(conteudo, tam, espaco); me.name = name; me.materials.append(m)
    ob = bpy.data.objects.new(name, me); col.objects.link(ob)
    if parent: ob.parent = parent
    ob.location = pos; ob.rotation_euler = VIRADO[virado] if isinstance(virado, str) else virado
    return ob

def vazio(name, pos, col, rz=0.0, parent=None):
    e = bpy.data.objects.new(name, None); col.objects.link(e); e.location = pos; e.rotation_euler = (0, 0, rz)
    e.empty_display_size = .4
    if parent: e.parent = parent
    return e

def luz(name, tipo, watts, cor, pos, col, parent=None, alvo=None, **kw):
    l = bpy.data.lights.new(name, tipo); l.energy = watts; l.color = lin(hx(cor))
    for k, v in kw.items(): setattr(l, k, v)
    ob = bpy.data.objects.new(name, l); col.objects.link(ob); ob.location = pos
    if parent: ob.parent = parent
    if alvo is not None:
        ob.rotation_euler = (Vector(alvo) - Vector(pos)).to_track_quat("-Z", "Y").to_euler()
    return ob

def adesivo(name, ponto_f, nu, nv, col, parent=None, pos=(0, 0, 0), mat_=None):
    bm = bmesh.new(); uvl = bm.loops.layers.uv.new("UVMap")
    g = [[bm.verts.new(ponto_f(i / nu, j / nv)) for j in range(nv + 1)] for i in range(nu + 1)]
    for i in range(nu):
        for j in range(nv):
            f = bm.faces.new((g[i][j], g[i + 1][j], g[i + 1][j + 1], g[i][j + 1]))
            for lp, (a, b) in zip(f.loops, ((i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1))):
                lp[uvl].uv = (a / nu, b / nv)
    return finish(name, bm, pos, mat_, col, parent, smooth=True)

DIR_U = {"-y": (1, 0, 0), "+y": (-1, 0, 0), "-x": (0, -1, 0), "+x": (0, 1, 0)}
def quadro(name, centro, virado, larg, alt, m, col, parent=None):
    du = Vector(DIR_U[virado]); c = Vector(centro)
    return adesivo(name, lambda u, v: c + du * (u - .5) * larg + Vector((0, 0, (v - .5) * alt)), 1, 1, col, parent, mat_=m)

def camera(nome, pos, alvo, lente=22):
    cd = bpy.data.cameras.new(nome); cd.lens = lente; cd.clip_end = 400
    ob = bpy.data.objects.new(nome, cd); C_LUZ.objects.link(ob); ob.location = pos
    ob.rotation_euler = (Vector(alvo) - Vector(pos)).to_track_quat("-Z", "Y").to_euler()
    return ob

def ponto(nome, x, y, olha=(0, -1), z=None):
    """Ponto usado pelo site (personagens, rotas): vazio P_<nome>; rz = para onde a pessoa olha."""
    return vazio("P_" + nome, (x, y, FZ if z is None else z), C_LUZ, math.atan2(olha[0], -olha[1]))
# ---- viatura (mesmo modelo e mesmas funcoes do Cassino clandestino: modelos/carros/perua.glb)
CARROS = os.path.join(AQUI, "modelos", "carros")
def repintar(img, cor, nome):
    w, h = img.size; px = np.empty(w * h * 4, np.float32); img.pixels.foreach_get(px); px = px.reshape(-1, 4)
    rgb = px[:, :3]; mx = rgb.max(1); mn = rgb.min(1); sat = (mx - mn) / np.maximum(mx, 1e-4)
    m = (sat > .3) & (mx > .12)
    if m.sum() < 100: return img
    ref = np.median(mx[m]); k = np.clip(mx[m] / ref, 0, 1.6)[:, None]
    rgb[m] = np.clip(np.array(hx(cor), np.float32)[None, :] * k, 0, 1)
    novo = bpy.data.images.new(nome, w, h, alpha=True); novo.pixels.foreach_set(px.ravel()); novo.pack()
    return novo

def carro_modelo(nome, col, arquivo, pos, rz, cor=None, escala=1.0):
    caminho = os.path.join(CARROS, arquivo + ".glb")
    if not os.path.exists(caminho): return None
    antes = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=caminho)
    novos = [o for o in bpy.data.objects if o not in antes]
    R = next(o for o in novos if o.parent is None); R.name = nome
    for o in novos:
        for c in list(o.users_collection): c.objects.unlink(o)
        col.objects.link(o)
        if o is not R: o.name = nome + "_" + o.name.split(".")[0]
    if escala != 1.0:
        for o in novos:
            if o.type == "MESH":
                o.data.transform(Matrix.Scale(escala, 4)); o.location = o.location * escala
    corpo = next(o for o in novos if o.type == "MESH" and "Carroceria" in o.name)
    feitos = {}
    for s in corpo.material_slots:
        m = s.material.copy(); m.name = "Modelo_%s_%s" % (nome, s.material.name.split(".")[0]); s.material = m
        b = next((n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)
        tex = next((n for n in m.node_tree.nodes if n.type == "TEX_IMAGE" and n.outputs["Color"].is_linked and any(l.to_socket.name == "Base Color" for l in n.outputs["Color"].links)), None)
        nm = m.name.lower()
        if cor and tex and tex.image and not any(k in nm for k in ("glass", "optic", "decal")):
            tex.image = feitos.setdefault(tex.image.name, repintar(tex.image, cor, "pintura_%s_%s" % (nome, tex.image.name)))
        if "glass" in nm and b:
            for l in list(b.inputs["Alpha"].links): m.node_tree.links.remove(l)
            for l in list(b.inputs["Base Color"].links): m.node_tree.links.remove(l)
            b.inputs["Base Color"].default_value = (.03, .045, .055, 1); b.inputs["Alpha"].default_value = .8
            b.inputs["Roughness"].default_value = .06; b.inputs["Metallic"].default_value = 0
            for attr, val in (("surface_render_method", "BLENDED"), ("blend_method", "BLEND")):
                try: setattr(m, attr, val)
                except Exception: pass
    for o in novos:
        if o.type == "MESH" and o is not corpo:
            for s in o.material_slots:
                if s.material and not s.material.name.startswith("Modelo_"):
                    m = s.material.copy(); m.name = "Modelo_%s_%s" % (nome, s.material.name.split(".")[0]); s.material = m
    R.location = pos; R.rotation_euler = (0, 0, rz)
    bpy.context.view_layer.update()
    pts = [Vector(c) for c in corpo.bound_box]
    hw = max(abs(p.y) for p in pts); comp = max(p.x for p in pts) - min(p.x for p in pts); alt = max(p.z for p in pts)
    ev = corpo.evaluated_get(bpy.context.evaluated_depsgraph_get())
    def sup_y(x, z, lado):
        ok, lc, _, _ = ev.ray_cast(Vector((x, lado * 3.0, z)), Vector((0, -lado, 0)))
        return lc.y if ok else lado * hw
    return R, sup_y, {"hw": hw, "comp": comp, "alt": alt}

def faixa_lateral(nome, R, col, sup_y, x0, x1, z0, z1, m, n=24):
    for lado in (1, -1):
        vs, fs = [], []
        for i in range(n + 1):
            x = x0 + (x1 - x0) * i / n
            for z in (z0, z1): vs.append((x, sup_y(x, z, lado) + lado * .006, z))
        for i in range(n): fs.append((2 * i, 2 * i + 2, 2 * i + 3, 2 * i + 1))
        malha(nome, vs, fs, m, col, R)

def giroflex(R, col, x, z, larg=1.1):
    box("Giroflex_Base", (.32, larg, .05), (x, 0, z), M["preto"], col, R, bevel=.015)
    n = 6; w = larg / n
    for k in range(n):
        y = -larg / 2 + w * (k + .5)
        box("Giroflex_Lente_%d" % (k + 1), (.28, w * .92, .09), (x, y, z + .07), M["giro_verm"] if k < 3 else M["giro_azul"], col, R, bevel=.022)
    luz("Giroflex_Luz_Vermelha", "POINT", 0, "#ff1a10", (x, -.35, z + .2), col, R)
    luz("Giroflex_Luz_Azul", "POINT", 0, "#2050ff", (x, .35, z + .2), col, R)
def arvore_proc(name, loc, flor=False):
    """Arvore procedural trazida do projeto 'Casa em silencio' (DV): galhos ramificados afinando + folhas individuais."""
    from mathutils import Euler
    rr = random.Random(sum(map(ord, name)) * 7919); larga = "Amendoeira" in name
    g = vazio(name, loc, C_PAT, rr.random() * 2 * PI); wood, leaf = bmesh.new(), bmesh.new()
    def galho(p, d, L, r, depth):
        end = p + d * L
        m = Matrix.Translation((p + end) / 2) @ d.to_track_quat("Z", "Y").to_matrix().to_4x4()
        bmesh.ops.create_cone(wood, cap_ends=False, segments=10 if depth > 2 else 6, radius1=r, radius2=r * .7, depth=L, matrix=m)
        if depth == 0:
            for k in range(30):
                c = end + Vector((rr.gauss(0, .5), rr.gauss(0, .5), rr.gauss(.1, .3))); sz = rr.uniform(.1, .17)
                q = Euler((rr.random() * PI, rr.random() * PI, rr.random() * PI)).to_matrix()
                leaf.faces.new([leaf.verts.new(c + q @ (Vector(v) * sz)) for v in ((-1, -.45, 0), (0, -.6, .05), (1, 0, 0), (0, .6, .05), (-1, .45, 0))])
            return
        for i in range(3 if depth > 1 else rr.choice((2, 3))):
            ax = Vector((rr.uniform(-1, 1), rr.uniform(-1, 1), 0)); ax = ax if ax.length >= .1 else Vector((1, 0, 0))
            nd = Matrix.Rotation(rr.uniform(.7, 1.1) if larga else rr.uniform(.35, .75), 3, ax.normalized()) @ d
            nd.z = max(nd.z, .05 if larga else .2); nd.normalize()
            galho(end, nd, L * rr.uniform(.62, .8), r * .62, depth - 1)
    galho(Vector((0, 0, 0)), Vector((rr.uniform(-.08, .08), rr.uniform(-.08, .08), 1)).normalized(), 2.6 if larga else 2.3, .17, 4)
    finish(name + "_Galhos", wood, (0, 0, 0), M["tronco"], C_PAT, g, smooth=True)
    finish(name + "_Folhas", leaf, (0, 0, 0), M["folha"], C_SOLTO, g)
    return g

# ================================================================== FASE 00 - PATIO DE INSTRUCAO
# Planta (metros): portao na frente (sul, y = -3,5), patio no meio, sala de instrucao a oeste (x -16..-8, y 6..16, com
# deposito escuro no fundo), estande de tiro a nordeste (x 2..16, y 15..33) com 3 baias e alvos a 5, 7,5 e 10 m.
# Centro de instrucao FICTICIO: sem nome, logotipo ou brasao de orgao real.
FZ = 0.0
PD = 3.2                                                       # pe-direito da sala de instrucao
C_RUA = collection("01_Rua"); C_PAT = collection("02_Patio"); C_SALA = collection("03_Sala")
C_MOV = collection("04_Sala_Moveis"); C_EST = collection("05_Estande"); C_DET = collection("06_Detalhes")
C_INT = collection("08_Interativos"); C_LUZ = collection("09_Luzes_Cameras"); C_VEIC = collection("10_Viatura")
C_SOLTO = collection("12_Objetos_Soltos"); C_BLOQ = collection("98_Bloqueios")

M = {
    "asfalto": mat("Asfalto", "#3a3a3c", .9), "faixa": mat("Pintura_Viaria_Branca", "#d8d6cc", .7),
    "calcada": mat("Calcada_Concreto", "#a19d95", .95), "meiofio": mat("Meio_Fio_Concreto", "#9c988f", .95),
    "patio": mat("Piso_Patio", "#8f8b84", .9), "grama": mat("Grama", "#5f7d3a", .95),
    "muro": mat("Muro_Reboco", "#d9d6cf", .95), "chapim": mat("Chapim_Concreto", "#a8a59e", .9),
    "muro_barra": mat("Muro_Barrado", "#8b8984", .9),
    "fachada": mat("Parede_Externa", "#d8cdb3", .9), "barra_ext": mat("Barra_Externa_Cinza", "#6f737a", .85),
    "parede": mat("Reboco_Interno", "#e4e1d9", .92), "laje": mat("Laje_Teto", "#e9e7e1", .95),
    "piso": mat("Piso_Granilite", "#a9a7a2", .45), "piso_est": mat("Piso_Estande", "#7d7f80", .8),
    "concreto": mat("Concreto_Aparente", "#a6a29a", .95), "brita": mat("Piso_Brita", "#a89d88", 1.0),
    "terra": mat("Terra_Talude", "#6b5036", 1.0),
    "porta_mad": mat("Porta_Madeira", "#7a5434", .6), "mad_cl": mat("Madeira_Clara", "#a07a52", .6),
    "metal": mat("Metal_Escovado", "#8a8c8e", .35, .4), "aco": mat("Metal_Pintado_Cinza", "#5d6166", .5, .3),
    "grade": mat("Grade_Metal", "#2f3a46", .5, .3), "telha": mat("Telha_Metalica", "#b9bcbd", .45, .3),
    "vidro": mat("Vidro_Janela", "#3b4a52", .08, alpha=.55), "esquadria": mat("Esquadria_Aluminio", "#3a3d42", .4, .3),
    "lamp_f": mat("Lampada_Fria", "#ffffff", .4, emit="#eaf2ff", forca=14),
    "lum_corpo": mat("Luminaria_Corpo_Aluminio", "#b9bdc2", .35, .6), "lum_tampa": mat("Luminaria_Tampa_Cinza", "#8d9196", .45, .3),
    "preto": mat("Preto_Fosco", "#17181a", .6), "branco": mat("Plastico_Branco", "#eceae4", .45),
    "quadro_branco": mat("Quadro_Branco", "#f3f3f0", .12), "cortica": mat("Mural_Cortica", "#9a7650", .9),
    "texto_pr": mat("Texto_Preto", "#1a1a1a", .6), "texto_br": mat("Texto_Branco", "#f4f4f0", .6),
    "texto_az": mat("Texto_Azul", "#16307f", .6), "texto_vm": mat("Texto_Vermelho", "#b01e1e", .6),
    "amarelo": mat("Demarcacao_Amarela", "#e2b21b", .6), "vermelho": mat("Plastico_Vermelho", "#b8231c", .5),
    "laranja": mat("Cone_Laranja", "#e2561c", .55), "azul": mat("Plastico_Azul", "#24508f", .5),
    "cadeira": mat("Cadeira_Plastico_Azul", "#2c5a9a", .5), "verde": mat("Placa_Verde", "#1f6b3a", .5),
    "tronco": mat("Tronco_Arvore", "#5c4b3c", 1), "folha": mat("Folhagem", "#3d6a35", .8),
    "papel": mat("Papel", "#f6f3ea", .9), "papelao": mat("Papelao", "#a27b4f", .9),
    "casa1": mat("Casa_Reboco_Amarelo", "#d9c07a", .9), "casa2": mat("Casa_Reboco_Rosa", "#cf9a8c", .9),
    "casa3": mat("Casa_Reboco_Verde", "#9db394", .9), "casa4": mat("Casa_Reboco_Branco", "#e2ded4", .9),
    "janela_esc": mat("Janela_Escura", "#23282c", .3), "telhado": mat("Telhado_Ceramica", "#8a4a32", .8),
    "pint_pm": mat("Viatura_Pintura_Branca", "#e9eaec", .3), "faixa_pm": mat("Viatura_Faixa_Azul", "#1e4fb8", .3),
    "giro_verm": mat("Giroflex_Vermelho", "#5a0a08", .2, emit="#ff1010", forca=.05),
    "giro_azul": mat("Giroflex_Azul", "#08205a", .2, emit="#1040ff", forca=.05),
    "borracha": mat("Borracha_Preta", "#151515", .8), "latao": mat("Chave_Latao", "#b08d3a", .35, .5),
    "lanterna": mat("Lanterna_Aluminio_Preto", "#26282b", .4, .4), "lente": mat("Lanterna_Lente", "#dfe6ea", .1),
}

def bloqueio(nome, tam, pos):
    o = box(nome, tam, pos, M["preto"], C_BLOQ); o.hide_render = True; return o

def parede(nome, a, b, m, col, vaos=(), h=PD, t=.2, z0=FZ, ext=None, barra=None):
    """Parede reta entre a e b com vaos [(d0, d1, zbase, ztopo)] a partir de a (mesma funcao do CIEP).
    barra = (material, lados, altura): faixa pintada embaixo (lados -1/+1 = lado da parede onde aparece)."""
    ax, ay = a; bx, by = b; horiz = abs(bx - ax) > abs(by - ay)
    L = abs(bx - ax) if horiz else abs(by - ay); sg = 1 if ((bx - ax) if horiz else (by - ay)) > 0 else -1
    def trecho(d0, d1, zb, zt, suf):
        if d1 - d0 < .01 or zt - zb < .01: return
        c = (d0 + d1) / 2
        pos = (ax + sg * c, ay, z0 + (zb + zt) / 2) if horiz else (ax, ay + sg * c, z0 + (zb + zt) / 2)
        box(nome + suf, (d1 - d0, t, zt - zb) if horiz else (t, d1 - d0, zt - zb), pos, m, col)
        if barra and zb < .01:
            mb, lados, hb = barra; hh = min(hb, zt)
            for ld in lados:
                off = ld * (t / 2 + .006)
                p2 = (pos[0], pos[1] + off, z0 + hh / 2) if horiz else (pos[0] + off, pos[1], z0 + hh / 2)
                box(nome + "_Barra", (d1 - d0, .012, hh) if horiz else (.012, d1 - d0, hh), p2, mb, col)
    if ext is None: ext = t / 2 if t >= .2 else -.07
    d = -ext
    for v0, v1, zb, zt in sorted(vaos):
        trecho(d, v0, 0, h, ""); trecho(v0, v1, 0, zb, "_Mureta"); trecho(v0, v1, zt, h, "_Verga"); d = v1
    trecho(d, L + ext, 0, h, "")

def janela(nome, centro, ao_longo_x, larg, z0, z1, col_vidro=None):
    """Janela de aluminio com vidro, encaixada no vao (centro = meio da parede)."""
    x, y = centro; h = z1 - z0; zc = FZ + (z0 + z1) / 2
    tam = (larg, .02, h) if ao_longo_x else (.02, larg, h)
    box(nome + "_Vidro", tam, (x, y, zc), M["vidro"], C_SOLTO)
    for s in (-1, 1):                                             # batentes e travessa do meio
        if ao_longo_x: box(nome + "_Esquadria", (.05, .1, h), (x + s * (larg / 2 - .025), y, zc), M["esquadria"], C_SOLTO)
        else: box(nome + "_Esquadria", (.1, .05, h), (x, y + s * (larg / 2 - .025), zc), M["esquadria"], C_SOLTO)
    box(nome + "_Esquadria", (larg, .1, .05) if ao_longo_x else (.1, larg, .05), (x, y, zc), M["esquadria"], C_SOLTO)
    box(nome + "_Peitoril", (larg + .1, .32, .04) if ao_longo_x else (.32, larg + .1, .04), (x, y, FZ + z0 - .02), M["chapim"], C_SOLTO)

MURO_H = 2.6
def muro(nome, a, b, h=MURO_H):
    """Muro do centro de instrucao: alvenaria rebocada, pilares a cada 3 m, chapim e barrado cinza embaixo."""
    ax, ay = a; bx, by = b; horiz = abs(bx - ax) > abs(by - ay)
    L = abs(bx - ax) if horiz else abs(by - ay); sg = 1 if ((bx - ax) if horiz else (by - ay)) > 0 else -1
    P = lambda d, off=0.0: (ax + sg * d, ay + off, 0) if horiz else (ax + off, ay + sg * d, 0)
    def caixa(nm, d0, d1, esp, z0, z1, m, col, off=0.0):
        c = P((d0 + d1) / 2, off); box(nm, (d1 - d0, esp, z1 - z0) if horiz else (esp, d1 - d0, z1 - z0), (c[0], c[1], FZ + (z0 + z1) / 2), m, col)
    caixa(nome, 0, L, .15, 0, h, M["muro"], C_PAT)
    caixa(nome + "_Chapim", -.05, L + .05, .25, h, h + .06, M["chapim"], C_PAT)
    for ld in (-1, 1): caixa(nome + "_Barrado", 0, L, .012, 0, .45, M["muro_barra"], C_PAT, off=ld * .081)
    n = max(1, round(L / 3.0))
    for k in range(n + 1):
        d = min(L - .15, max(.15, L * k / n)); c = P(d)
        box(nome + "_Pilar_Muro", (.3, .3, h + .05), (c[0], c[1], FZ + (h + .05) / 2), M["muro"], C_PAT)

def luminaria(nome, x, y, ztopo, col, comp=1.25, ao_longo_x=True, mdif=None):
    mdif = mdif or M["lamp_f"]
    if ao_longo_x:
        box(nome + "_Luz_Corpo", (comp, .055, .03), (x, y, ztopo - .015), M["lum_corpo"], col, bevel=.004)
        cyl(nome + "_Luz_Difusor", .022, .022, comp - .04, (x, y, ztopo - .034), mdif, col, rot=(0, PI / 2, 0), seg=10)
    else:
        box(nome + "_Luz_Corpo", (.055, comp, .03), (x, y, ztopo - .015), M["lum_corpo"], col, bevel=.004)
        cyl(nome + "_Luz_Difusor", .022, .022, comp - .04, (x, y, ztopo - .034), mdif, col, rot=(PI / 2, 0, 0), seg=10)
def tubo(nome, x, y, watts, ztopo=FZ + PD, col=C_SALA, ao_longo_x=True):
    luminaria(nome, x, y, ztopo, col, ao_longo_x=ao_longo_x)
    luz(nome + "_Luz", "POINT", watts, "#eaf2ff", (x, y, ztopo - .4), C_LUZ, shadow_soft_size=.3)

_PECAS = {}
def peca_glb(nome, arq, pai, col=None):
    """Modelo pronto do autor (modelos/<arq>, copiado dos outros treinos) como filhos do vazio 'pai'.
    Materiais com imagem ganham o prefixo Modelo_ (o pipeline mantem a UV do autor). Devolve False sem o arquivo."""
    cam = os.path.join(AQUI, "modelos", arq)
    if arq not in _PECAS:
        _PECAS[arq] = []
        if os.path.exists(cam):
            antes = set(bpy.data.objects); bpy.ops.import_scene.gltf(filepath=cam)
            for o in [o for o in bpy.data.objects if o not in antes]:
                if o.type == "MESH":
                    if not o.data.materials: o.data.materials.append(M["preto"])
                    for i, m in enumerate(o.data.materials):
                        if m and not m.name.startswith("Modelo_"): m.name = "Modelo_%s_%d" % (os.path.splitext(arq)[0], i)
                    _PECAS[arq].append((o.data, o.matrix_world.copy()))
                bpy.data.objects.remove(o, do_unlink=True)
    if not _PECAS[arq]:
        say("aviso: modelos/%s nao encontrado" % arq); return False
    for k_, (me, mw) in enumerate(_PECAS[arq]):
        ob = bpy.data.objects.new("%s_%d" % (nome, k_), me); (col or C_SOLTO).objects.link(ob)
        ob.parent = pai; ob.matrix_parent_inverse.identity(); ob.matrix_basis = mw
    return True

# ------------------------------------------------------------------ 1. rua e vizinhanca (do outro lado da rua)
box("Rua_Asfalto", (90, 10, .1), (0, -11, FZ - .15), M["asfalto"], C_RUA)
for x in range(-42, 44, 6): box("Rua_Faixa", (3.0, .12, .005), (x, -11, FZ - .097), M["faixa"], C_RUA)
box("Calcada_Frente", (90, 2.35, .1), (0, -4.83, FZ - .05), M["calcada"], C_RUA)
box("Meio_Fio", (90, .15, .17), (0, -6.0, FZ - .085), M["meiofio"], C_RUA)
box("Calcada_Oposta", (90, 3.0, .1), (0, -17.5, FZ - .05), M["calcada"], C_RUA)
box("Meio_Fio_Oposto", (90, .15, .17), (0, -16.0, FZ - .085), M["meiofio"], C_RUA)
x = -40.0; k = 0
while x < 40:                                                  # casas e pequenos comercios: reboco colorido, janelas escuras
    w = [7.0, 6.0, 8.0, 5.5][k % 4]; h = [6.2, 3.4, 6.6, 3.6][(k * 3) % 4]; mc = M["casa%d" % (1 + k % 4)]
    cx = x + w / 2; box("Vizinho_Casa", (w - .1, 8, h), (cx, -23, FZ + h / 2), mc, C_RUA)
    box("Vizinho_Telhado", (w + .1, 8.4, .25), (cx, -23, FZ + h + .12), M["telhado"] if k % 2 else M["chapim"], C_RUA)
    for andar in range(1 if h < 5 else 2):
        z = 1.5 + andar * 3.0
        for j in range(max(1, int(w // 2.6))):
            xj = x + 1.3 + j * 2.6
            if andar == 0 and j == 0: box("Vizinho_Porta", (.95, .05, 2.1), (xj, -18.98, FZ + 1.05), M["grade"], C_RUA)
            else: box("Vizinho_Janela", (1.2, .05, 1.1), (xj, -18.98, FZ + z), M["janela_esc"], C_RUA)
    x += w; k += 1
for x in (-22, 0, 22): cyl("Poste_Rua", .09, .12, 8.0, (x, -16.6, FZ + 4.0), M["aco"], C_RUA, seg=10)

# ------------------------------------------------------------------ 2. patio, muro, portao e guarita
box("Patio_Piso", (36, 37.5, .1), (0, 15.25, FZ - .05), M["patio"], C_PAT)
for y in range(0, 34, 6): box("Patio_Junta", (35.8, .025, .004), (0, y, FZ + .002), M["chapim"], C_SOLTO)
for xx in (-12, -6, 0, 6, 12): box("Patio_Junta", (.025, 37.3, .004), (xx, 15.25, FZ + .002), M["chapim"], C_SOLTO)
for sx in (-1, 1):                                             # canteiros de grama junto ao muro da frente
    box("Canteiro_Grama", (11.5, 2.0, .06), (sx * 11.8, -2.35, FZ + .03), M["grama"], C_PAT)
    box("Canteiro_Meio_Fio", (11.5, .12, .14), (sx * 11.8, -1.3, FZ + .07), M["meiofio"], C_PAT)
muro("Muro_Frente_O", (-18, -3.5), (-3.25, -3.5)); muro("Muro_Frente_L", (3.25, -3.5), (18, -3.5))
muro("Muro_Lateral_O", (-18, -3.5), (-18, 34)); muro("Muro_Lateral_L", (18, -3.5), (18, 34)); muro("Muro_Fundos", (-18, 34), (18, 34))
for sx in (-1, 1):
    box("Portao_Coluna", (.5, .5, 3.1), (sx * 3.25, -3.5, FZ + 1.55), M["muro"], C_PAT)
    box("Portao_Coluna_Chapim", (.62, .62, .06), (sx * 3.25, -3.5, FZ + 3.13), M["chapim"], C_PAT)
r = vazio("Portao_Correr", (3.4, -3.25, FZ), C_PAT)            # portao de correr aberto, encostado no muro por dentro
box("Portao_Quadro_Sup", (6.2, .05, .06), (3.1, 0, 2.3), M["grade"], C_SOLTO, r)
box("Portao_Quadro_Inf", (6.2, .05, .06), (3.1, 0, .12), M["grade"], C_SOLTO, r)
for k in range(32): box("Portao_Barra", (.025, .025, 2.2), (.08 + k * .195, 0, 1.2), M["grade"], C_SOLTO, r)
box("Portao_Trilho", (12.6, .08, .02), (3.0, -3.5, FZ + .01), M["metal"], C_SOLTO)
# placa do centro de instrucao (ficticio, sem brasao): sobre o portao, de frente para a rua
box("Placa_Portao_Chapa", (5.4, .06, .7), (0, -3.62, FZ + 3.6), M["azul"], C_SOLTO)
for sx in (-1, 1): box("Placa_Portao_Suporte", (.08, .08, .6), (sx * 2.9, -3.5, FZ + 3.35), M["grade"], C_SOLTO)
texto("Placa_Portao_Texto", "CENTRO DE INSTRUÇÃO", .26, (0, -3.66, FZ + 3.7), "-y", M["texto_br"], C_SOLTO)
texto("Placa_Portao_Sub", "TREINAMENTO BÁSICO · FASE 00", .13, (0, -3.66, FZ + 3.38), "-y", M["texto_br"], C_SOLTO)
GX, GY = 6.4, -1.9                                              # guarita a direita de quem entra
parede("Guarita_Frente", (GX - 1.3, GY - 1.2), (GX + 1.3, GY - 1.2), M["fachada"], C_PAT, h=2.6)
parede("Guarita_Fundo", (GX - 1.3, GY + 1.2), (GX + 1.3, GY + 1.2), M["fachada"], C_PAT, vaos=[(.3, 1.2, 0, 2.1)], h=2.6)
parede("Guarita_Lado_L", (GX + 1.3, GY - 1.1), (GX + 1.3, GY + 1.1), M["fachada"], C_PAT, h=2.6, ext=0.0)
parede("Guarita_Lado_O", (GX - 1.3, GY - 1.1), (GX - 1.3, GY + 1.1), M["fachada"], C_PAT, vaos=[(.4, 1.8, 1.0, 2.1)], h=2.6, ext=0.0)
janela("Guarita_Janela", (GX - 1.3, GY), False, 1.4, 1.0, 2.1)
box("Guarita_Laje", (3.1, 2.9, .15), (GX, GY, FZ + 2.67), M["laje"], C_PAT)
box("Guarita_Bancada", (.5, 2.0, .05), (GX - 1.0, GY, FZ + .9), M["mad_cl"], C_DET)
texto("Guarita_Placa", "GUARDA", .2, (GX - 1.42, GY, FZ + 2.35), "-x", M["texto_az"], C_SOLTO)

# arvores (procedurais, do projeto Casa em Silencio) e bancos de concreto
for nome, (x, y) in (("Arvore_Patio_1", (-15.0, -0.6)), ("Arvore_Patio_2", (15.2, 3.0)), ("Arvore_Patio_3", (-14.5, 27.0)), ("Arvore_Patio_4", (-3.5, 31.5))):
    arvore_proc(nome, (x, y, FZ))
    cyl(nome + "_Canteiro", 1.0, 1.0, .12, (x, y, FZ + .06), M["grama"], C_PAT, seg=16)
for (x, y, rz) in ((-4.0, 2.0, 0), (-1.5, 14.5, PI / 2)):
    rb = vazio("Banco_Patio", (x, y, FZ), C_DET, rz)
    box("Banco_Patio_Tampo", (1.8, .42, .08), (0, 0, .46), M["concreto"], C_DET, rb, bevel=.01)
    for sx in (-1, 1): box("Banco_Patio_Pe", (.12, .36, .42), (sx * .7, 0, .21), M["concreto"], C_DET, rb)
# cones de sinalizacao (area de instrucao)
def cone(nome, x, y):
    rc = vazio(nome, (x, y, FZ), C_DET)
    box(nome + "_Base", (.36, .36, .03), (0, 0, .015), M["laranja"], C_DET, rc)
    cyl(nome + "_Corpo", .13, .025, .66, (0, 0, .36), M["laranja"], C_DET, rc, seg=16)
    cyl(nome + "_Faixa", .095, .075, .1, (0, 0, .42), M["branco"], C_DET, rc, seg=16)
for k, (x, y) in enumerate(((-2.2, 4.0), (2.2, 4.0), (-2.2, 8.0), (2.2, 8.0), (5.0, 13.4), (10.0, 13.4))): cone("Cone_%d" % k, x, y)

# ------------------------------------------------------------------ 3. sala de instrucao (com deposito sem janelas no fundo)
SX0, SX1, SY0, SY1, SDEP = -16.0, -8.0, 6.0, 16.0, 13.0
box("Sala_Piso", (SX1 - SX0, SY1 - SY0, .1), ((SX0 + SX1) / 2, (SY0 + SY1) / 2, FZ - .04), M["piso"], C_SALA)
box("Sala_Calcada", (1.2, SY1 - SY0 + 1.2, .1), (SX1 + .6, (SY0 + SY1) / 2, FZ - .035), M["calcada"], C_SALA)
BAR = (M["barra_ext"], (1,), .9)                               # barrado cinza do lado de fora
parede("Sala_Parede_Sul", (SX0, SY0), (SX1, SY0), M["fachada"], C_SALA, vaos=[(1.6, 3.4, 1.0, 2.3), (4.8, 6.6, 1.0, 2.3)], barra=(M["barra_ext"], (-1,), .9))
parede("Sala_Parede_Leste", (SX1, SY0), (SX1, SY1), M["fachada"], C_SALA, vaos=[(.8, 2.6, 1.0, 2.3), (3.55, 4.45, 0, 2.1), (5.2, 6.6, 1.0, 2.3)], barra=BAR)
parede("Sala_Parede_Norte", (SX0, SY1), (SX1, SY1), M["fachada"], C_SALA, barra=BAR)
parede("Sala_Parede_Oeste", (SX0, SY0), (SX0, SY1), M["fachada"], C_SALA, barra=(M["barra_ext"], (-1,), .9))      # parede do quadro: sem janelas
# reboco interno (pele fina por dentro, outra cor): o lado de fora fica com a fachada
for nome, a, b, vaos, ld in (("Sala_Interna_Sul", (SX0, SY0 + .11), (SX1, SY0 + .11), [(1.6, 3.4, 1.0, 2.3), (4.8, 6.6, 1.0, 2.3)], 0),
                             ("Sala_Interna_Leste", (SX1 - .11, SY0), (SX1 - .11, SY1), [(.8, 2.6, 1.0, 2.3), (3.55, 4.45, 0, 2.1), (5.2, 6.6, 1.0, 2.3)], 0),
                             ("Sala_Interna_Norte", (SX0, SY1 - .11), (SX1, SY1 - .11), [], 0),
                             ("Sala_Interna_Oeste", (SX0 + .11, SY0), (SX0 + .11, SY1), [], 0)):
    parede(nome, a, b, M["parede"], C_SALA, vaos=vaos, t=.02, ext=-.1)
parede("Sala_Divisoria_Deposito", (SX0, SDEP), (SX1, SDEP), M["parede"], C_SALA, vaos=[(5.5, 6.4, 0, 2.1)], t=.12, ext=-.1)
box("Sala_Laje", (SX1 - SX0 + .5, SY1 - SY0 + .5, .16), ((SX0 + SX1) / 2, (SY0 + SY1) / 2, FZ + PD + .08), M["laje"], C_SALA)
box("Sala_Platibanda_S", (SX1 - SX0 + .5, .15, .5), ((SX0 + SX1) / 2, SY0 - .175, FZ + PD + .4), M["fachada"], C_SALA)
box("Sala_Platibanda_N", (SX1 - SX0 + .5, .15, .5), ((SX0 + SX1) / 2, SY1 + .175, FZ + PD + .4), M["fachada"], C_SALA)
box("Sala_Platibanda_L", (.15, SY1 - SY0 + .5, .5), (SX1 + .175, (SY0 + SY1) / 2, FZ + PD + .4), M["fachada"], C_SALA)
box("Sala_Platibanda_O", (.15, SY1 - SY0 + .5, .5), (SX0 - .175, (SY0 + SY1) / 2, FZ + PD + .4), M["fachada"], C_SALA)
box("Sala_Marquise", (1.3, 2.4, .1), (SX1 + .65, 10.0, FZ + 2.55), M["laje"], C_SALA)       # pequena cobertura sobre a porta
for (cx, cy, alx, L) in ((SX0 + 2.5, SY0, True, 1.8), (SX0 + 5.7, SY0, True, 1.8), (SX1, SY0 + 1.7, False, 1.8), (SX1, SY0 + 5.9, False, 1.4)):
    janela("Sala_Janela", (cx, cy), alx, L, 1.0, 2.3)
texto("Sala_Placa_Porta", "SALA DE INSTRUÇÃO", .16, (SX1 + .12, 10.0, FZ + 2.8), "+x", M["texto_az"], C_SOLTO)
box("Sala_Placa_Fundo", (.03, 2.2, .32), (SX1 + .105, 10.0, FZ + 2.8), M["branco"], C_SOLTO)
box("Deposito_Batente", (.9, .16, .06), (-10.05, SDEP, FZ + 2.13), M["porta_mad"], C_SALA)
texto("Deposito_Placa", "DEPÓSITO", .1, (-10.05, SDEP - .08, FZ + 2.32), "-y", M["texto_pr"], C_SOLTO)
for x, y in ((-13.8, 8.0), (-10.2, 8.0), (-13.8, 11.2), (-10.2, 11.2)): tubo("Luz_Sala", x, y, 38)
# deposito: luminaria apagada (o aluno usa a lanterna)
luminaria("Deposito_Luminaria_Apagada", -12.0, 14.5, FZ + PD, C_SALA, mdif=M["branco"])

# moveis da sala
rm = vazio("Sala_Mesa", (-14.3, 12.0, FZ), C_MOV)          # mesa do instrutor, ao lado do quadro
box("Sala_Mesa_Tampo", (.8, 1.6, .04), (0, 0, .74), M["mad_cl"], C_MOV, rm, bevel=.006)
for sx in (-1, 1):
    for sy in (-1, 1): box("Sala_Mesa_Pe", (.04, .04, .72), (sx * .36, sy * .74, .36), M["aco"], C_MOV, rm)
box("Sala_Mesa_Saia", (.04, 1.4, .18), (.36, 0, .62), M["aco"], C_MOV, rm)
def cadeira(nome, x, y, rz):
    rc = vazio(nome, (x, y, FZ), C_MOV, rz)
    box(nome + "_Assento", (.44, .42, .04), (0, 0, .45), M["cadeira"], C_MOV, rc, bevel=.01)
    box(nome + "_Encosto", (.42, .04, .34), (0, .2, .7), M["cadeira"], C_MOV, rc, bevel=.01)
    for sx in (-1, 1):
        for sy in (-1, 1): box(nome + "_Pe", (.025, .025, .45), (sx * .19, sy * .18, .225), M["aco"], C_MOV, rc)
for i in range(2):
    for j in range(3): cadeira("Sala_Cadeira", -12.6 + i * 1.2, 8.4 + j * 1.2, -PI / 2)      # viradas para o quadro (oeste)
cadeira("Sala_Cadeira_Instrutor", -15.2, 12.0, PI / 2)
box("Sala_Quadro_Branco", (.03, 2.6, 1.2), (SX0 + .14, 10.0, FZ + 1.55), M["quadro_branco"], C_MOV)
box("Sala_Quadro_Moldura", (.04, 2.7, 1.3), (SX0 + .125, 10.0, FZ + 1.55), M["esquadria"], C_MOV)
for k, (t, z, tam, m) in enumerate((("INSTRUÇÃO BÁSICA", 1.95, .13, "texto_az"), ("1. Olhar   2. Andar   3. Marcadores", 1.72, .075, "texto_pr"),
                                    ("4. Conversar   5. Menu   6. Porta e objetos", 1.58, .075, "texto_pr"), ("7. Lanterna   8. Estande   9. Ordem verbal", 1.44, .075, "texto_pr"),
                                    ("Segurança em primeiro lugar", 1.18, .085, "texto_vm"))):
    texto("Sala_Quadro_Texto", t, tam, (SX0 + .16, 10.0, FZ + z), "+x", M[m], C_SOLTO)
ra = vazio("Sala_Armario", (-12.6, 12.68, FZ), C_MOV)          # armario de aco encostado na divisoria do deposito
box("Sala_Armario_Corpo", (.9, .45, 1.9), (0, 0, .95), M["aco"], C_MOV, ra, bevel=.008)
box("Sala_Armario_Fresta", (.008, .46, 1.8), (0, .001, .95), M["preto"], C_SOLTO, ra)
for sx in (-1, 1): box("Sala_Armario_Puxador", (.02, .03, .14), (sx * .05, -.235, 1.05), M["metal"], C_SOLTO, ra)
rq = vazio("Sala_Quadro_Avisos", (-12.0, SY0 + .13, FZ + 1.55), C_SOLTO, PI)
peca_glb("Sala_Quadro_Avisos_Peca", "quadro_avisos.glb", rq)
rr_ = vazio("Sala_Relogio", (SX0 + .14, 12.4, FZ + 2.45), C_SOLTO, PI / 2)
peca_glb("Sala_Relogio_Peca", "relogio_parede.glb", rr_)
re_ = vazio("Sala_Extintor", (SX1 - .3, 8.95, FZ + .01), C_SOLTO, PI / 2)
peca_glb("Sala_Extintor_Peca", "extintor_guarita.glb", re_)
box("Sala_Extintor_Placa", (.01, .25, .35), (SX1 - .125, 8.95, FZ + 1.4), M["vermelho"], C_SOLTO)
# deposito: estante de aco com caixas, cones empilhados e o quadro de chaves (a chave do estande fica nele)
rs = vazio("Deposito_Estante", (-14.2, 15.55, FZ), C_MOV)
for z in (.05, .55, 1.05, 1.55, 1.95): box("Deposito_Estante_Prateleira", (2.2, .5, .025), (0, 0, z), M["aco"], C_MOV, rs)
for sx in (-1, 1):
    for sy in (-1, 1): box("Deposito_Estante_Coluna", (.035, .035, 2.0), (sx * 1.08, sy * .23, 1.0), M["aco"], C_MOV, rs)
for k in range(7):
    z = [.07, .57, 1.07, 1.57][k % 4]; x = -.8 + (k * .53) % 1.7
    box("Deposito_Caixa", (.42, .36, .3), (x, 0, z + .15), M["papelao"], C_MOV, rs, bevel=.01)
for k in range(4): cyl("Deposito_Cone", .13, .025, .66, (-9.2, 15.4, FZ + .33 + k * .1), M["laranja"], C_MOV, seg=14)
box("Deposito_Quadro_Chaves", (.6, .02, .45), (-11.3, SY1 - .14, FZ + 1.5), M["mad_cl"], C_MOV)
for k in range(5): cyl("Deposito_Gancho", .006, .006, .05, (-11.52 + k * .11, SY1 - .17, FZ + 1.58), M["metal"], C_SOLTO, rot=(PI / 2, 0, 0), seg=6)
texto("Deposito_Quadro_Chaves_Texto", "CHAVES", .05, (-11.3, SY1 - .155, FZ + 1.67), "-y", M["texto_pr"], C_SOLTO)

# ------------------------------------------------------------------ 4. estande de tiro (3 baias, alvos a 5, 7,5 e 10 m)
EX0, EX1, EY0, EY1 = 2.0, 16.0, 15.0, 33.0
LINHA = 19.4                                                    # linha de tiro (faixa amarela no piso)
box("Estande_Piso_Coberto", (EX1 - EX0, LINHA - EY0 + .2, .1), ((EX0 + EX1) / 2, (EY0 + LINHA + .2) / 2, FZ - .035), M["piso_est"], C_EST)
box("Estande_Piso_Brita", (EX1 - EX0, EY1 - LINHA - .2, .1), ((EX0 + EX1) / 2, (LINHA + .2 + EY1) / 2, FZ - .03), M["brita"], C_EST)
parede("Estande_Parede_Sul", (EX0, EY0), (EX1, EY0), M["concreto"], C_EST, vaos=[(1.2, 2.1, 0, 2.1), (6.0, 9.0, 1.2, 2.2)], h=3.4, t=.25)
janela("Estande_Janela", (EX0 + 7.5, EY0), True, 3.0, 1.2, 2.2)
for sx, xx in ((-1, EX0), (1, EX1)):
    parede("Estande_Parede_Lateral", (xx, EY0), (xx, EY1), M["concreto"], C_EST, h=4.2, t=.3, ext=.15)
parede("Estande_Parapeito_Fundo", (EX0, EY1), (EX1, EY1), M["concreto"], C_EST, h=5.5, t=.4, ext=.15)
# talude de terra que segura os projeteis
bm = bmesh.new()
vs = [bm.verts.new(v) for v in ((EX0 + .15, 30.9, FZ), (EX1 - .15, 30.9, FZ), (EX1 - .15, EY1 - .2, FZ), (EX0 + .15, EY1 - .2, FZ),
                                 (EX1 - .15, EY1 - .2, FZ + 4.6), (EX0 + .15, EY1 - .2, FZ + 4.6))]
for f in ((0, 1, 4, 5), (1, 2, 4), (0, 5, 3), (2, 3, 5, 4), (0, 3, 2, 1)): bm.faces.new([vs[i] for i in f])
bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
finish("Estande_Talude_Terra", bm, (0, 0, 0), M["terra"], C_EST)
# defletores (vigas de concreto atravessadas sobre a linha de fogo)
for yb in (24.0, 28.0): box("Estande_Defletor", (EX1 - EX0 + .2, .3, .9), ((EX0 + EX1) / 2, yb, FZ + 3.75), M["concreto"], C_EST)
# cobertura da linha de tiro
for xc in (EX0 + .15, 7.0, 11.0, EX1 - .15): box("Estande_Pilar", (.25, .25, 3.3), (xc, LINHA + .1, FZ + 1.65), M["concreto"], C_EST)
box("Estande_Viga", (EX1 - EX0, .3, .35), ((EX0 + EX1) / 2, LINHA + .1, FZ + 3.35), M["concreto"], C_EST)
box("Estande_Cobertura", (EX1 - EX0 + .3, LINHA - EY0 + .9, .12), ((EX0 + EX1) / 2, (EY0 + LINHA + .4) / 2, FZ + 3.55), M["telha"], C_EST)
box("Estande_Forro", (EX1 - EX0 - .2, LINHA - EY0 + .2, .02), ((EX0 + EX1) / 2, (EY0 + LINHA) / 2, FZ + 3.17), M["laje"], C_EST)
for x in (5.0, 9.0, 13.0): tubo("Luz_Estande", x, 17.0, 30, ztopo=FZ + 3.16, col=C_EST, ao_longo_x=False)
# baias: bancada, divisorias e numero
BAIAS = (5.0, 9.0, 13.0)
for i, bx in enumerate(BAIAS):
    rb = vazio("Estande_Bancada_%d" % (i + 1), (bx, LINHA - .55, FZ), C_EST)
    box("Estande_Bancada_Tampo", (1.7, .55, .05), (0, 0, 1.0), M["mad_cl"], C_EST, rb, bevel=.006)
    box("Estande_Bancada_Frente", (1.7, .05, .97), (0, .25, .49), M["aco"], C_EST, rb)
    for sx in (-1, 1): box("Estande_Bancada_Pe", (.05, .5, .97), (sx * .82, 0, .49), M["aco"], C_EST, rb)
    texto("Estande_Numero_Baia", str(i + 1), .32, (bx, LINHA - .27, FZ + 2.6), "-y", M["texto_br"], C_SOLTO)
    box("Estande_Numero_Fundo", (.5, .03, .5), (bx, LINHA - .25, FZ + 2.6), M["azul"], C_SOLTO)
for xd in (7.0, 11.0): box("Estande_Divisoria", (.08, 2.4, 2.1), (xd, LINHA - .9, FZ + 1.05), M["mad_cl"], C_EST)
box("Estande_Linha_Tiro", (EX1 - EX0 - .3, .12, .006), ((EX0 + EX1) / 2, LINHA + .3, FZ + .02), M["amarelo"], C_SOLTO)
for d, cor in ((5.0, "texto_br"), (7.5, "texto_br"), (10.0, "texto_br")):           # marcas de distancia na lateral
    box("Estande_Marca_Distancia", (.06, .5, .3), (EX0 + .19, LINHA + .3 + d, FZ + 1.2), M["amarelo"], C_SOLTO)
    texto("Estande_Marca_Texto", ("%.1f m" % d).replace(".0", "").replace(".", ","), .12, (EX0 + .23, LINHA + .3 + d, FZ + 1.2), "+x", M["texto_pr"], C_SOLTO)
# alvos: so os postes ficam na cena (a placa com a silhueta gira e e feita no site)
for i, (bx, d) in enumerate(zip(BAIAS, (5.0, 7.5, 10.0))):
    ya = LINHA + .3 + d
    box("Estande_Alvo_Base", (.6, .35, .12), (bx, ya, FZ + .06), M["concreto"], C_EST)
    cyl("Estande_Alvo_Poste", .035, .035, 1.0, (bx, ya, FZ + .55), M["aco"], C_EST, seg=10)
# placa de regras na parede, perto da porta
box("Estande_Placa_Regras", (2.4, .03, 1.5), (EX0 + 4.4, EY0 + .14, FZ + 1.75), M["branco"], C_SOLTO)
box("Estande_Placa_Regras_Topo", (2.4, .035, .28), (EX0 + 4.4, EY0 + .145, FZ + 2.36), M["vermelho"], C_SOLTO)
texto("Estande_Regras_Titulo", "REGRAS DO ESTANDE", .13, (EX0 + 4.4, EY0 + .17, FZ + 2.36), "+y", M["texto_br"], C_SOLTO)
for k, t in enumerate(("1. Arma sempre apontada para o alvo", "2. Dedo fora do gatilho até mirar", "3. Só atire com o alvo de frente",
                       "4. Ninguém à frente da linha amarela", "5. Terminou: arma no coldre")):
    texto("Estande_Regras_Linha", t, .075, (EX0 + 4.4, EY0 + .17, FZ + 2.0 - k * .22), "+y", M["texto_pr"], C_SOLTO)
box("Estande_Placa_Entrada", (2.6, .05, .5), (EX0 + 1.65, EY0 - .17, FZ + 2.75), M["vermelho"], C_SOLTO)
texto("Estande_Placa_Entrada_Texto", "ESTANDE DE TIRO", .2, (EX0 + 1.65, EY0 - .2, FZ + 2.75), "-y", M["texto_br"], C_SOLTO)
texto("Estande_Aviso_Porta", "ENTRADA SOMENTE COM INSTRUTOR", .07, (EX0 + 1.65, EY0 - .2, FZ + 2.38), "-y", M["texto_pr"], C_SOLTO)

# ------------------------------------------------------------------ 5. interativos
def porta(nome, dobradica, rz, m, larg=.88):
    r = vazio(nome, (dobradica[0], dobradica[1], FZ), C_INT, rz)
    box(nome + "_Folha", (larg, .045, 2.08), (larg / 2, 0, 1.04), m, C_INT, r)
    for s in (-1, 1):
        cyl(nome + "_Macaneta_Roseta", .028, .028, .012, (larg - .08, s * .029, 1.02), M["metal"], C_INT, r, rot=(PI / 2, 0, 0), seg=12)
        box(nome + "_Macaneta", (.12, .018, .016), (larg - .08 - .05, s * .07, 1.02), M["metal"], C_INT, r, bevel=.006)
    return r
porta("I_Porta_Sala", (SX1, 9.56), PI / 2, M["porta_mad"])
porta("I_Porta_Estande", (EX0 + 1.21, EY0), 0, M["aco"])
def item(nome, pos, rz=0.0): return vazio(nome, pos, C_INT, rz)
ZM = FZ + .76                                                   # tampo da mesa
r = item("I_Radio", (-14.15, 11.45, ZM), -.4)
if not peca_glb("I_Radio_Peca", "radio_ht.glb", r, C_INT):
    box("I_Radio_Corpo", (.06, .035, .14), (0, 0, .07), M["preto"], C_INT, r, bevel=.008)
r = item("I_Prancheta", (-14.35, 11.95, ZM), .15)
box("I_Prancheta_Placa", (.23, .32, .006), (0, 0, .003), M["mad_cl"], C_INT, r, bevel=.002)
box("I_Prancheta_Folha", (.21, .28, .002), (0, -.01, .007), M["papel"], C_INT, r)
box("I_Prancheta_Prendedor", (.09, .03, .012), (0, .145, .01), M["metal"], C_INT, r)
for k in range(6): box("I_Prancheta_Linha", (.15, .004, .001), (0, .08 - k * .035, .0085), M["texto_pr"], C_INT, r)
r = item("I_Lanterna", (-14.2, 12.5, ZM), .3)                 # lanterna tatica deitada sobre a mesa
cyl("I_Lanterna_Corpo", .014, .014, .14, (0, 0, .016), M["lanterna"], C_INT, r, rot=(0, PI / 2, 0), seg=14)
cyl("I_Lanterna_Cabeca", .021, .017, .04, (.085, 0, .022), M["lanterna"], C_INT, r, rot=(0, PI / 2, 0), seg=14)
cyl("I_Lanterna_Lente", .018, .018, .004, (.106, 0, .022), M["lente"], C_INT, r, rot=(0, PI / 2, 0), seg=14)
r = item("I_Chave_Estande", (-11.41, SY1 - .19, FZ + 1.5), 0)      # pendurada no quadro de chaves do deposito
box("I_Chave_Argola", (.03, .004, .03), (0, 0, .07), M["metal"], C_INT, r)
box("I_Chave_Haste", (.012, .004, .06), (0, 0, .03), M["latao"], C_INT, r)
box("I_Chave_Etiqueta", (.04, .003, .07), (0, -.004, -.02), M["vermelho"], C_INT, r, bevel=.002)

# ------------------------------------------------------------------ 6. viatura (mesmo modelo do Cassino e do CIEP; adesivo generico, sem brasao)
r = carro_modelo("Viatura", C_VEIC, "perua", (11.6, 6.8, 0), PI / 2, cor="#eceded", escala=1.08)
if r:
    VTR, sy_, inf = r
    giroflex(VTR, C_VEIC, -.25, inf["alt"] + .03, larg=1.05)
    faixa_lateral("Viatura_Listra_Azul", VTR, C_VEIC, sy_, -2.0, 1.68, .54, .71, M["faixa_pm"])
    for lado in (1, -1):
        v = "+y" if lado > 0 else "-y"
        texto("Adesivo_Policia", "POLÍCIA", .1, (-.15, sy_(-.15, .89, lado) + lado * .008, .89), v, M["texto_az"], C_VEIC, VTR)
        texto("Adesivo_Instrucao", "INSTRUÇÃO", .07, (1.0, sy_(1.0, .9, lado) + lado * .008, .9), v, M["texto_az"], C_VEIC, VTR)
else:
    say("aviso: modelos/carros/perua.glb nao encontrado; cena sem viatura")

# ------------------------------------------------------------------ 7. sol, ceu, pontos e cameras
sol = luz("Sol", "SUN", 4.5, "#fff2dc", (0, 0, 40), C_LUZ, angle=math.radians(2.0))     # mesmo sol do CIEP (manha no Rio)
sol.rotation_euler = (math.radians(48), 0, math.radians(-35))
ponto("Inicio", 0.0, -1.6, (0, 1))
ponto("Anel_A", 0.0, 6.0, (0, 1)); ponto("Anel_B", -4.6, 3.0, (-1, 0))
ponto("Marcador_Viatura", 11.6, 6.8, (0, 1)); ponto("Marcador_Sala", SX1 + .6, 10.0, (1, 0)); ponto("Marcador_Estande", EX0 + 1.65, EY0 - .5, (0, -1))
ponto("Instrutor", -5.6, 10.4, (1, 0))
ponto("Instrutor_Tiro", 6.6, 16.6, (-.3, 1)); ponto("Abordagem", 7.5, 11.0, (0, -1))
for i, bx in enumerate(BAIAS):
    ponto("Baia_%d" % (i + 1), bx, LINHA - 1.25, (0, 1)); ponto("Alvo_%d" % (i + 1), bx, LINHA + .3 + (5.0, 7.5, 10.0)[i], (0, -1))
camera("Camera_Portao", (0, -2.2, FZ + 1.6), (0, 10, FZ + 1.4), 16)
camera("Camera_Patio", (4.0, 0.5, FZ + 1.6), (-8.0, 11.0, FZ + 1.6), 16)
camera("Camera_Sala", (-8.9, 7.0, FZ + 1.6), (-13.5, 12.5, FZ + 1.0), 14)
camera("Camera_Deposito", (-10.0, 12.2, FZ + 1.6), (-12.5, 15.6, FZ + 1.2), 14)
camera("Camera_Estande", (9.0, 16.2, FZ + 1.6), (9.0, 28.0, FZ + 1.2), 16)
p = camera("Camera_Planta", (0, 15, 90.0), (0, 15, 0)); p.data.type = "ORTHO"; p.data.ortho_scale = 46
scene.camera = bpy.data.objects["Camera_Patio"]
world = bpy.data.worlds.get("World") or bpy.data.worlds.new("World"); scene.world = world
bg = world.node_tree.nodes.get("Background")
if bg:
    bg.inputs["Color"].default_value = (*lin(hx("#9fbcd8")), 1); bg.inputs["Strength"].default_value = 1.0
HDRI_CEU = os.path.normpath(os.path.join(AQUI, "..", "04_ThreeJS", "hdri", "kloofendal_48d_partly_cloudy_puresky_2k.hdr"))
if bg and os.path.exists(HDRI_CEU):                             # mesma luz de ceu do CIEP (o site gira a cupula para combinar)
    nt = world.node_tree
    tc = nt.nodes.new("ShaderNodeTexCoord"); mp = nt.nodes.new("ShaderNodeMapping"); env = nt.nodes.new("ShaderNodeTexEnvironment")
    env.image = bpy.data.images.load(HDRI_CEU, check_existing=True)
    mp.inputs["Rotation"].default_value = (0, 0, math.radians(17))
    lim = nt.nodes.new("ShaderNodeVectorMath"); lim.operation = "MINIMUM"; lim.inputs[1].default_value = (3.0, 3.0, 3.0)
    nt.links.new(tc.outputs["Generated"], mp.inputs["Vector"]); nt.links.new(mp.outputs["Vector"], env.inputs["Vector"])
    nt.links.new(env.outputs["Color"], lim.inputs[0]); nt.links.new(lim.outputs["Vector"], bg.inputs["Color"])
    bg.inputs["Strength"].default_value = 0.55
scene.unit_settings.system = "METRIC"
scene.render.resolution_x, scene.render.resolution_y = 1920, 1080
scene.render.engine = "CYCLES"; scene.cycles.samples = 128; scene.cycles.use_denoising = True
for attr, val in (("view_transform", "AgX"), ("look", "AgX - Medium High Contrast")):
    try: setattr(scene.view_settings, attr, val)
    except Exception: pass
bloqueio("Bloqueio_Talude", (EX1 - EX0, 2.2, 4.0), ((EX0 + EX1) / 2, 31.9, FZ + 2.0))     # ninguem sobe no talude
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(AQUI, "fase00.blend"))
tris = sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in scene.objects if o.type == "MESH")
say("cena salva: %d objetos, %d triangulos (antes da otimizacao)" % (len(scene.objects), tris))
