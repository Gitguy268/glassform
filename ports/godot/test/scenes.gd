extends SceneTree
# Draws the test scenes, to compare them with Apple's glass:
#   godot --path ports/godot --script test/scenes.gd -- /path/to/fidelity /path/to/output


func _initialize() -> void:
	var arguments := OS.get_cmdline_user_args()
	var fidelity := arguments[0]
	var out := arguments[1]
	DirAccess.make_dir_recursive_absolute(out)
	var scenes: Array = JSON.parse_string(FileAccess.get_file_as_string(fidelity + "/scenes.json")).scenes
	for scene: Dictionary in scenes:
		if scene.shapes.size() != 1:
			continue
		var shape: Dictionary = scene.shapes[0]
		var page := SubViewport.new()
		page.size = Vector2i(720, 480)
		page.size_2d_override = Vector2i(360, 240)
		page.size_2d_override_stretch = true
		page.render_target_update_mode = SubViewport.UPDATE_ALWAYS
		var picture := TextureRect.new()
		picture.texture = ImageTexture.create_from_image(Image.load_from_file("%s/backgrounds/%s.png" % [fidelity, scene.background]))
		picture.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
		picture.size = Vector2(360, 240)
		page.add_child(picture)
		var glass := LiquidGlass.new()
		glass.position = Vector2(shape.x, shape.y)
		glass.size = Vector2(shape.w, shape.h)
		if shape.shape == "rect":
			glass.corner_radius = shape.radius
		if shape.variant == "clear":
			glass.look = LiquidGlass.Look.CLEAR
		elif scene.appearance == "dark":
			glass.look = LiquidGlass.Look.REGULAR_DARK
		if shape.get("tint"):
			glass.tint = Color.html(shape.tint)
		page.add_child(glass)
		root.add_child(page)
		await process_frame
		await RenderingServer.frame_post_draw
		page.get_texture().get_image().save_png("%s/%s.png" % [out, scene.id])
		page.queue_free()
	quit()
