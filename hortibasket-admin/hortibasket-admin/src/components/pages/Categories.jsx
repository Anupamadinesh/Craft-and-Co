import { useCallback, useEffect, useState } from "react";
import { adminApi } from "../../services/api.js";
import "./Categories.css";

const API_BASE = (
  import.meta.env.VITE_API_URL ||
  "http://localhost:5001/api"
).replace(/\/+$/, "");
const SERVER_URL = API_BASE.replace(/\/api$/, "");

function categoryImageUrl(image) {
  if (!image) return "";
  if (/^https?:\/\//i.test(image)) return image;
  return `${SERVER_URL}${image}`;
}

export default function Categories() {
  const [categories, setCategories] = useState([]);
  const [name, setName] = useState("");
  const [image, setImage] = useState(null);
  const [imagePreview, setImagePreview] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  useEffect(() => {
    return () => {
      if (imagePreview.startsWith("blob:")) {
        URL.revokeObjectURL(imagePreview);
      }
    };
  }, [imagePreview]);

  const fetchCategories = useCallback(async () => {
    const data = await adminApi("/admin/categories");
    if (!Array.isArray(data)) {
      throw new Error("Invalid categories response");
    }
    return data;
  }, []);

  const loadCategories = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      setCategories(await fetchCategories());
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  }, [fetchCategories]);

  useEffect(() => {
    let active = true;

    fetchCategories()
      .then((data) => {
        if (active) setCategories(data);
      })
      .catch((requestError) => {
        if (active) setError(requestError.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [fetchCategories]);

  const addCategory = async (event) => {
    event.preventDefault();
    setSaving(true);
    setError("");
    setMessage("");

    try {
      const body = new FormData();
      body.append("name", name);
      if (image) body.append("image", image);

      await adminApi("/admin/categories", {
        method: "POST",
        body
      });
      setName("");
      setImage(null);
      setImagePreview("");
      setMessage("Category added.");
      await loadCategories();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSaving(false);
    }
  };

  const updateCategory = async (category, updates) => {
    setSaving(true);
    setError("");
    setMessage("");

    try {
      let body = updates;
      if (updates.image instanceof File || updates.removeImage) {
        body = new FormData();
        Object.entries(updates).forEach(([key, value]) => {
          if (key === "image" && value instanceof File) {
            body.append("image", value);
          } else if (key !== "image") {
            body.append(key, String(value));
          }
        });
      }

      const savedCategory = await adminApi(`/admin/categories/${encodeURIComponent(category.slug)}`, {
        method: "PATCH",
        body
      });
      setMessage("Category updated.");
      await loadCategories();
      return savedCategory;
    } catch (requestError) {
      setError(requestError.message);
      return null;
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="categories-page">
      <div className="category-heading">
        <div>
          <h1>Product categories</h1>
          <p>Manage the categories sellers can use for new listings.</p>
        </div>
        <button type="button" onClick={loadCategories} disabled={loading}>
          Refresh
        </button>
      </div>

      <p className="category-note">
        Deactivating a category prevents new listings and removes it from the
        customer category menu. Existing products are not deleted or changed.
      </p>

      {error && <p className="error" role="alert">{error}</p>}
      {message && <p className="success" role="status">{message}</p>}

      <form className="category-add" onSubmit={addCategory}>
        <label htmlFor="category-name">Add a category</label>
        <input
          id="category-name"
          value={name}
          onChange={(event) => setName(event.target.value)}
          minLength={2}
          maxLength={60}
          placeholder="Category name"
          required
        />
        <label className="category-upload" htmlFor="new-category-image">
          Category image (optional)
          <input
            id="new-category-image"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            onChange={(event) => {
              const file = event.target.files?.[0] || null;
              setImage(file);
              setImagePreview(file ? URL.createObjectURL(file) : "");
            }}
          />
        </label>
        {imagePreview && (
          <img className="category-image-preview" src={imagePreview} alt="Category preview" />
        )}
        <button type="submit" disabled={saving}>
          {saving ? "Saving..." : "Add category"}
        </button>
      </form>

      {loading ? (
        <p>Loading categories...</p>
      ) : categories.length === 0 ? (
        <p>No categories found.</p>
      ) : (
        <div className="category-list">
          {categories.map((category) => (
            <CategoryRow
              key={`${category.slug}:${category.name}`}
              category={category}
              saving={saving}
              onSave={updateCategory}
            />
          ))}
        </div>
      )}
    </section>
  );
}

function CategoryRow({ category, saving, onSave }) {
  const [name, setName] = useState(category.name);
  const [image, setImage] = useState(null);
  const [removeImage, setRemoveImage] = useState(false);
  const [preview, setPreview] = useState(categoryImageUrl(category.image));

  useEffect(() => {
    return () => {
      if (preview.startsWith("blob:")) {
        URL.revokeObjectURL(preview);
      }
    };
  }, [preview]);

  const saveChanges = async () => {
    const trimmed = name.trim();
    const updates = {};
    if (trimmed && trimmed !== category.name) updates.name = trimmed;
    if (image) updates.image = image;
    if (removeImage) updates.removeImage = true;

    if (Object.keys(updates).length) {
      const savedCategory = await onSave(category, updates);
      if (savedCategory) {
        setImage(null);
        setRemoveImage(false);
        setPreview(categoryImageUrl(savedCategory.image));
      }
    }
  };

  const hasChanges = (
    (name.trim() && name.trim() !== category.name) ||
    image ||
    removeImage
  );

  return (
    <article className="category-row">
      <div className="category-fields">
        <label>
          Display name
          <input
            value={name}
            onChange={(event) => setName(event.target.value)}
            minLength={2}
            maxLength={60}
          />
        </label>
        <span>
          Slug: <code>{category.slug}</code>
        </span>
        <div className="category-image-field">
          {preview ? (
            <img className="category-image-preview" src={preview} alt={`${category.name} category`} />
          ) : (
            <span className="category-image-empty">No image</span>
          )}
          <label>
            Category image
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={(event) => {
                const file = event.target.files?.[0] || null;
                setImage(file);
                setPreview(file ? URL.createObjectURL(file) : categoryImageUrl(category.image));
                setRemoveImage(false);
              }}
            />
          </label>
          {category.image && !removeImage && (
            <button type="button" onClick={() => {
              setImage(null);
              setRemoveImage(true);
              setPreview("");
            }}>
              Remove image
            </button>
          )}
          {image && (
            <button type="button" onClick={() => {
              setImage(null);
              setPreview(removeImage ? "" : categoryImageUrl(category.image));
            }}>
              Clear selected image
            </button>
          )}
        </div>
      </div>
      <span className={`category-state ${category.active ? "active" : "inactive"}`}>
        {category.active ? "Active" : "Inactive"}
      </span>
      <div className="category-actions">
        <button
          type="button"
          onClick={saveChanges}
          disabled={saving || !hasChanges || !name.trim()}
        >
          Save changes
        </button>
        <button
          type="button"
          className={category.active ? "danger" : ""}
          onClick={() => onSave(category, { active: !category.active })}
          disabled={saving}
        >
          {category.active ? "Deactivate" : "Activate"}
        </button>
      </div>
    </article>
  );
}
