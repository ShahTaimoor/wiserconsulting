const AdminDocument = require("../models/AdminDocument");

const withNames = (query) => query.populate("country", "name").populate("visaCategory", "name");

class DocumentRepository {
  /** The list leaves out the text, which can be long. */
  findAll() {
    return withNames(AdminDocument.find().select("-content").sort({ updatedAt: -1 }));
  }
  findById(id) {
    return AdminDocument.findById(id);
  }
  findByIdWithNames(id) {
    return withNames(AdminDocument.findById(id));
  }
  countBy(filter) {
    return AdminDocument.countDocuments(filter);
  }
  create(data) {
    return AdminDocument.create(data);
  }
  update(id, data) {
    return AdminDocument.findByIdAndUpdate(id, { $set: data }, { new: true, runValidators: true });
  }
  remove(id) {
    return AdminDocument.findByIdAndDelete(id);
  }
}

module.exports = new DocumentRepository();
