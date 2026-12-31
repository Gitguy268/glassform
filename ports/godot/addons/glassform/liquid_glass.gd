@tool
class_name LiquidGlass
extends Control
## Liquid glass over everything drawn before it. Children are drawn on top.
##
## Glass that lies over other glass needs a [BackBufferCopy] in between to see it.

enum Look { REGULAR_LIGHT, REGULAR_DARK, CLEAR }

const SHADERS: Array[Shader] = [
	preload("regular_light.gdshader"),
	preload("regular_dark.gdshader"),
	preload("clear.gdshader"),
]
## Room for the shadow.
const MARGIN := 64.0

@export var look := Look.REGULAR_LIGHT:
	set(value):
		look = value
		queue_redraw()
## At most half the short side, so a high number gives a capsule.
@export_range(0, 1000, 1, "or_greater") var corner_radius := 1000.0:
	set(value):
		corner_radius = value
		queue_redraw()
## 0 for circular corners, 0.6 for Apple's.
@export_range(0, 1) var corner_smoothing := 0.6:
	set(value):
		corner_smoothing = value
		queue_redraw()
@export var tint := Color.TRANSPARENT:
	set(value):
		tint = value
		queue_redraw()


func _init() -> void:
	material = ShaderMaterial.new()


func _validate_property(property: Dictionary) -> void:
	if property.name == "material":
		property.usage = PROPERTY_USAGE_NONE


func _draw() -> void:
	if size.x <= 0 or size.y <= 0:
		return
	var glass := material as ShaderMaterial
	glass.shader = SHADERS[look]
	glass.set_shader_parameter(&"panel_size", size)
	glass.set_shader_parameter(&"corner_radius", minf(corner_radius, minf(size.x, size.y) / 2))
	glass.set_shader_parameter(&"corner_smoothing", corner_smoothing)
	glass.set_shader_parameter(&"panel_tint", tint)
	draw_rect(Rect2(Vector2.ZERO, size).grow(MARGIN), Color.WHITE)
